/**
 * Decides whether a shell command is a single, simple, read-only invocation that
 * may run without asking the user.
 *
 * This is an allowlist that fails closed: anything not positively understood
 * (chaining, redirection, expansion, an unknown program, an unknown option of a
 * program that can write or execute) returns false and the user is asked.
 *
 * It does not restrict which files may be read.
 */

const MAX_COMMAND_LENGTH = 4096;

/** Active even inside double quotes: expansion, substitution and escapes. */
const UNSAFE_IN_DOUBLE_QUOTES = new Set(['$', '`', '\\']);

/** Shell operators, expansions and globs when they appear unquoted. */
const UNSAFE_UNQUOTED = new Set([
  ...UNSAFE_IN_DOUBLE_QUOTES,
  ';',
  '&',
  '|',
  '<',
  '>',
  '(',
  ')',
  '{',
  '}',
  // A glob can expand to a file name that is then read as an option.
  '*',
  '?',
  '[',
]);

/** Splits one simple command into words, or null if it is anything more. */
function splitSimpleCommand(command: string): string[] | null {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quote: '"' | "'" | null = null;

  for (const char of command) {
    if (char === '\n' || char === '\r' || char === '\0') return null;
    if (quote) {
      if (char === quote) quote = null;
      else if (quote === '"' && UNSAFE_IN_DOUBLE_QUOTES.has(char)) return null;
      else word += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      inWord = true;
      continue;
    }
    if (char === ' ' || char === '\t') {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
      continue;
    }
    if (UNSAFE_UNQUOTED.has(char)) return null;
    // `#` starts a comment only at the beginning of a word.
    if (char === '#' && !inWord) return null;
    word += char;
    inWord = true;
  }

  if (quote) return null;
  if (inWord) words.push(word);
  return words;
}

type ArgumentRule = (args: readonly string[]) => boolean;

const anyArguments: ArgumentRule = () => true;
const noArguments: ArgumentRule = (args) => args.length === 0;

const isOption = (arg: string): boolean => arg.startsWith('-') && arg !== '-';

/** Every option must match; other arguments are limited to `maxOperands`. */
function onlyOptions(allowed: RegExp, maxOperands = Number.POSITIVE_INFINITY): ArgumentRule {
  return (args) =>
    args.every((arg) => !isOption(arg) || allowed.test(arg)) &&
    args.filter((arg) => !isOption(arg)).length <= maxOperands;
}

/**
 * True if `arg` is `--name`, `--name=value`, or an abbreviation of it. GNU-style
 * parsers accept any unambiguous prefix of a long option.
 */
function isLongOption(arg: string, names: readonly string[]): boolean {
  if (!arg.startsWith('--') || arg.length < 3) return false;
  const given = arg.split('=', 1)[0];
  return names.some((name) => name.startsWith(given) || given === name);
}

/** `find` actions that run programs, delete, or write files. */
const FIND_ACTIONS = new Set([
  '-exec',
  '-execdir',
  '-ok',
  '-okdir',
  '-delete',
  '-fls',
  '-fprint',
  '-fprint0',
  '-fprintf',
]);

/** `rg` options that run another program. */
const rgArguments: ArgumentRule = (args) =>
  args.every(
    (arg) =>
      !isLongOption(arg, ['--pre', '--pre-glob', '--hostname-bin', '--search-zip']) &&
      !/^-[^-]*z/.test(arg)
  );

/**
 * Read-only git subcommands. No global options (`-c`, `-C`, `--exec-path`) are
 * accepted before the subcommand.
 */
const GIT_SUBCOMMANDS = new Set(['status', 'diff', 'log', 'show', 'rev-parse', 'ls-files']);

const gitArguments: ArgumentRule = ([subcommand, ...rest]) =>
  subcommand !== undefined &&
  GIT_SUBCOMMANDS.has(subcommand) &&
  rest.every((arg) => !isLongOption(arg, ['--output', '--ext-diff', '--textconv']));

const COMMAND_RULES: ReadonlyMap<string, ArgumentRule> = new Map<string, ArgumentRule>([
  ['ls', anyArguments],
  ['cat', anyArguments],
  ['head', anyArguments],
  ['tail', anyArguments],
  ['wc', anyArguments],
  ['grep', anyArguments],
  ['diff', anyArguments],
  ['cut', anyArguments],
  ['tr', anyArguments],
  ['echo', anyArguments],
  ['pwd', anyArguments],
  ['whoami', noArguments],
  ['uname', anyArguments],
  ['which', anyArguments],
  ['type', anyArguments],
  ['basename', anyArguments],
  ['dirname', anyArguments],
  ['realpath', anyArguments],
  ['readlink', anyArguments],
  // `date` and `hostname` can set system state through options or operands.
  ['date', (args) => args.every((arg) => arg.startsWith('+') || /^-[uRI]+$/.test(arg))],
  ['hostname', onlyOptions(/^-[fsdi]$/, 0)],
  // The second operand of `uniq` is an output file.
  ['uniq', onlyOptions(/^-[cdiuz]+$/, 1)],
  // `sort -o` writes a file and `--compress-program` runs one.
  ['sort', onlyOptions(/^-[bdfghiMnRrsuVz]+$/)],
  ['tree', onlyOptions(/^-[adfFhps]+$/)],
  ['file', onlyOptions(/^(-[bikLh]+|--brief|--mime|--mime-type)$/)],
  ['find', (args) => args.every((arg) => !FIND_ACTIONS.has(arg))],
  ['rg', rgArguments],
  ['git', gitArguments],
]);

export function isSafeReadOnlyShellCommand(command: string): boolean {
  if (command.length > MAX_COMMAND_LENGTH) return false;
  const words = splitSimpleCommand(command.trim());
  if (!words || words.length === 0) return false;
  const [program, ...args] = words;
  return COMMAND_RULES.get(program)?.(args) ?? false;
}
