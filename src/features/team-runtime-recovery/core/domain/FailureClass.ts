import type { RuntimeFailureReasonCode } from '../../contracts';

/**
 * The five questions a person asks of a failure: is it the network, am I signed in,
 * did I run out, is something set up wrong, or is the app itself at fault.
 */
export type FailureClass = 'network' | 'auth' | 'quota' | 'config' | 'defect' | 'unknown';

export interface FailureClassAdvice {
  title: string;
  /** What to do next, in plain words. */
  action: string;
  /** Whether trying the same thing again can help without any change. */
  retryHelps: boolean;
}

export const FAILURE_CLASS_ADVICE: Readonly<Record<FailureClass, FailureClassAdvice>> = {
  network: {
    title: 'Could not reach the service',
    action: 'Check the connection, then try again. Nothing was changed.',
    retryHelps: true,
  },
  auth: {
    title: 'Sign-in needed',
    action: 'Sign in again for this provider. Trying again will not help until you do.',
    retryHelps: false,
  },
  quota: {
    title: 'Usage limit reached',
    action: 'Wait for the limit to reset or pick another provider. Nothing is switched for you.',
    retryHelps: false,
  },
  config: {
    title: 'Something is not set up correctly',
    action: 'Open the details, fix the setting or missing file they name, then try again.',
    retryHelps: false,
  },
  defect: {
    title: 'The app hit a fault',
    action:
      'Copy the diagnostics from the details and report them. Trying again may fail the same way.',
    retryHelps: false,
  },
  unknown: {
    title: 'Something went wrong',
    action: 'Open the details to see what the provider reported.',
    retryHelps: false,
  },
};

const BY_REASON_CODE: Readonly<Record<RuntimeFailureReasonCode, FailureClass | null>> = {
  quota_exhausted: 'quota',
  rate_limited: 'quota',
  auth_error: 'auth',
  codex_native_timeout: 'network',
  network_error: 'network',
  provider_overloaded: 'network',
  request_timeout: 'network',
  filesystem_error: 'config',
  client_error: 'config',
  request_conflict: 'config',
  protocol_proof_missing: 'defect',
  backend_error: 'defect',
  // The person stopped it; there is nothing to report.
  user_cancelled: null,
  unknown: 'unknown',
};

/** Null when nothing failed from the person's point of view, such as a cancellation. */
export function failureClassFromReasonCode(code: RuntimeFailureReasonCode): FailureClass | null {
  return code in BY_REASON_CODE ? BY_REASON_CODE[code] : 'unknown';
}

const TEXT_RULES: readonly (readonly [FailureClass, readonly RegExp[]])[] = [
  [
    'auth',
    [
      /\b(401|403)\b/,
      /not logged in|authentication required|unauthori[sz]ed|invalid[ _-]?(api[ _-]?key|token|grant)|refresh_token_reused|please (log|sign) in|login required/i,
    ],
  ],
  [
    'quota',
    [
      /\b429\b/,
      /quota|rate[ _-]?limit|usage limit|insufficient (credit|balance)|billing|too many requests/i,
    ],
  ],
  [
    'network',
    [
      /econn(reset|refused|aborted)|etimedout|enotfound|eai_again|epipe|socket hang up/i,
      /timed? ?out|fetch failed|network error|unable to connect|connect failed|dns|unreachable|temporarily unavailable|service unavailable|overloaded/i,
    ],
  ],
  [
    'defect',
    [
      /contract_violation|invariant|unexpected (token|response shape)|internal error|typeerror|referenceerror|assertion/i,
    ],
  ],
  [
    'config',
    [
      /enoent|not installed|not found|missing|no such file|eacces|permission denied|not configured|invalid (config|setting|model)|unsupported|unavailable model|binary failed to start/i,
    ],
  ],
];

/**
 * Classifies a launch preflight or bridge failure from its text. The first matching
 * class wins, in the order a person would check: sign-in, usage, connection, fault, setup.
 * Text that matches nothing is unknown, never guessed.
 */
export function failureClassFromText(detail: string): FailureClass {
  for (const [failureClass, patterns] of TEXT_RULES) {
    if (patterns.some((pattern) => pattern.test(detail))) return failureClass;
  }
  return 'unknown';
}
