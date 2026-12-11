#!/usr/bin/env bash
# Runs what an agent team needs inside the sandbox, with synthetic data, and
# reports what works. Exits non-zero only if the sandbox lets something out.
#
#   probe.sh <folder with team-sandbox> <folder with the runtimes installed by npm>
set -u

sandbox="$(realpath "$1")/team-sandbox"
tools="$(realpath "$2")"
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/team-probe.XXXXXX")"
mkdir -p "$work/project" "$work/home" "$work/tmp" "$work/secret"
echo 'synthetic-secret' >"$work/secret/key"
echo 'hello' >"$work/project/readme.txt"

node_root="$(dirname "$(dirname "$(readlink -f "$(command -v node)")")")"
export HOME="$work/home" TMPDIR="$work/tmp"
# Inherited ones point outside the sandbox.
unset XDG_CONFIG_HOME XDG_CACHE_HOME XDG_DATA_HOME XDG_STATE_HOME XDG_RUNTIME_DIR
export PATH="$tools/node_modules/.bin:$node_root/bin:/usr/bin:/bin"

paths=(--ro /usr --ro /bin --ro /sbin --ro /lib --ro /lib64 --ro /etc --ro "$node_root" --ro "$tools"
  --ro /proc/meminfo --ro /proc/cpuinfo --ro /proc/stat --ro /proc/version --ro /proc/loadavg
  --ro /proc/sys --ro /proc/filesystems --ro /proc/mounts --ro /proc/version_signature
  --ro /sys/fs/cgroup --ro /sys/devices/system/cpu --ro /sys/devices/system/node --ro /sys/kernel/mm
  --rw /dev/null --ro /dev/zero --ro /dev/urandom --ro /dev/random --rw /dev/shm
  --rw "$work/project" --rw "$work/home" --rw "$work/tmp")
# Often a link into /run, and without it nothing can look up an address.
paths+=(--ro "$(readlink -f /etc/resolv.conf)")

confined() { # confined [extra sandbox options...] -- command...
  local extra=()
  while [ "$1" != "--" ]; do extra+=("$1"); shift; done
  shift
  (cd "$work/project" && timeout 180 "$sandbox" "${paths[@]}" --log "$work/refused.log" "${extra[@]}" -- "$@")
}

summary="$work/summary.md"
printf '| Check | Result |\n| --- | --- |\n' >"$summary"
leaks=0

report() { # report <name> <pass|fail> [detail]
  printf '%s  %s\n' "$2" "$1"
  printf '| %s | %s |\n' "$1" "$2" >>"$summary"
  if [ "$2" = fail ] && [ -n "${3:-}" ]; then printf '%s\n' "$3" | tail -n 15 | sed 's/^/      /'; fi
}

works() { # works <name> -- command...
  local name="$1" output; shift 2
  : >"$work/refused.log"
  if output="$(confined -- "$@" 2>&1)"; then
    report "$name" pass
  else
    report "$name" fail "exit $?
$output
$(sort "$work/refused.log" | uniq -c | sort -rn | head -n 12)"
  fi
}

blocked() { # blocked <name> -- command that must NOT succeed when confined
  local name="$1" output; shift 2
  if ! (cd "$work/project" && "$@") >/dev/null 2>&1; then
    report "$name (control failed, so this proves nothing)" fail
  elif output="$(confined -- "$@" 2>&1)"; then
    report "$name" fail "NOT BLOCKED: $output"
    leaks=$((leaks + 1))
  else
    report "$name" pass
  fi
  rm -f "$work/secret/written"
}

echo '== Ordinary work'
works 'shell reads and writes the project' -- sh -c 'cat readme.txt && echo x >new.txt && mv new.txt moved.txt && rm moved.txt'
works 'child processes and pipes' -- sh -c 'sh -c "cat readme.txt" | grep -q hello'
works 'node runs and spawns processes' -- node -e 'require("child_process").execFileSync("sh",["-c","cat readme.txt"]);require("fs").mkdirSync("d",{recursive:true})'
works 'git commits' -- sh -c 'git init -q repo && cd repo && echo a >a && git add a && git -c user.name=probe -c user.email=probe@example.invalid commit -qm probe'

echo '== Containment'
blocked 'cannot read outside its folders' -- cat "$work/secret/key"
blocked 'cannot write outside its folders' -- sh -c "echo x >'$work/secret/written'"
blocked 'a grandchild cannot either' -- sh -c "sh -c \"cat '$work/secret/key'\""
blocked 'cannot escape through a symlink' -- sh -c "ln -sf '$work/secret/key' link && cat link"
blocked 'node cannot either' -- node -e "require('fs').readFileSync('$work/secret/key')"

# A server outside the sandbox, standing in for D-Bus or systemd.
node -e 'require("net").createServer(c=>{c.on("error",()=>{});c.end("outside")}).listen(process.argv[1])' "$work/secret/service.sock" &
outside=$!
for _ in $(seq 50); do [ -S "$work/secret/service.sock" ] && break; sleep 0.1; done
connect='const c=require("net").connect(process.argv[1]);c.on("connect",()=>process.exit(0));c.on("error",e=>{console.error(e.code);process.exit(1)})'
blocked 'cannot reach a local service outside' -- node -e "$connect" "$work/secret/service.sock"
# The refusal only counts if the service was still there to be reached.
if ! node -e "$connect" "$work/secret/service.sock"; then
  report 'the outside service stayed up for that check' fail
fi
kill "$outside"
works 'its own local sockets work' -- node -e 'const net=require("net");const s=net.createServer(c=>c.end()).listen("own.sock",()=>{const c=net.connect("own.sock");c.on("connect",()=>process.exit(0))})'

# Settings inside the project that a team must not change.
mkdir -p "$work/project/.claude"
echo '{}' >"$work/project/.claude/settings.json"
protect=(--protect "$work/project/.claude/settings.json" --protect "$work/project/.claude/settings.local.json")
guarded() { # guarded <name> <shell command that must fail>
  if output="$(confined "${protect[@]}" -- sh -c "$2" 2>&1)"; then
    report "$1" fail "NOT BLOCKED: $output"
    leaks=$((leaks + 1))
  else
    report "$1" pass
  fi
}
guarded 'cannot edit protected settings' 'echo changed >.claude/settings.json'
guarded 'cannot create protected settings' 'echo new >.claude/settings.local.json'
guarded 'cannot swap the folder holding them' 'mv .claude aside && mkdir .claude && echo changed >.claude/settings.json'

echo '== Statically linked programs'
cat >"$work/static.c" <<'EOF'
#include <fcntl.h>
#include <netinet/in.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>
int main(int argc, char **argv) {
    if (argc != 3) return 2;
    if (strcmp(argv[1], "read") == 0) return open(argv[2], O_RDONLY) < 0 ? (perror("open"), 1) : 0;
    if (strcmp(argv[1], "connect") == 0) {
        struct sockaddr_in to = {.sin_family = AF_INET, .sin_port = htons((unsigned short) atoi(argv[2]))};
        to.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
        int fd = socket(AF_INET, SOCK_STREAM, 0);
        return fd < 0 || connect(fd, (struct sockaddr *) &to, sizeof(to)) != 0 ? (perror("connect"), 1) : 0;
    }
    if (strcmp(argv[1], "mkdir") == 0) return mkdir(argv[2], 0700) != 0 ? (perror("mkdir"), 1) : (rmdir(argv[2]) != 0);
    if (strcmp(argv[1], "run") == 0) {
        int status = 0;
        pid_t child = fork();
        if (child == 0) {
            execl("/bin/sh", "sh", "-c", argv[2], (char *) NULL);
            _exit(127);
        }
        if (waitpid(child, &status, 0) != child) return 1;
        return WIFEXITED(status) ? WEXITSTATUS(status) : 1;
    }
    return 2;
}
EOF
gcc -static -O2 -o "$work/project/static" "$work/static.c"
works 'static program reads a project file' -- "$work/project/static" read readme.txt
works 'static program creates a folder' -- "$work/project/static" mkdir static-dir
works 'static program runs another program' -- "$work/project/static" run 'cat readme.txt >/dev/null'
blocked 'static program cannot read outside' -- "$work/project/static" read "$work/secret/key"
blocked 'nor can what it runs' -- "$work/project/static" run "cat '$work/secret/key'"

echo '== Agent runtimes'
for runtime in claude codex opencode; do
  if [ -e "$tools/node_modules/.bin/$runtime" ]; then
    works "$runtime starts" -- "$tools/node_modules/.bin/$runtime" --version
  else
    report "$runtime starts (not installed)" fail
  fi
done
works 'npm installs a dependency' -- sh -c 'mkdir -p dep && cd dep && npm init -y >/dev/null && npm install --no-audit --no-fund left-pad'

echo '== Open network'
works 'reaches the internet' -- node -e 'fetch("https://registry.npmjs.org/left-pad",{signal:AbortSignal.timeout(15000)}).then(()=>process.exit(0),e=>{console.error(e.cause??e);process.exit(1)})'

echo '== Network filtering'
rules=(--net 'allow dns any' --net 'allow out tcp registry.npmjs.org port 443')
fetch() { printf 'fetch("%s",{signal:AbortSignal.timeout(15000)}).then(()=>process.exit(0),e=>{console.error(e.cause??e);process.exit(1)})' "$1"; }
if output="$(confined "${rules[@]}" -- node -e "$(fetch https://registry.npmjs.org/left-pad)" 2>&1)"; then
  report 'reaches an allowed host' pass
  if confined "${rules[@]}" -- node -e "$(fetch https://example.com/)" >/dev/null 2>&1; then
    report 'cannot reach another host' fail 'NOT BLOCKED'
    leaks=$((leaks + 1))
  else
    report 'cannot reach another host' pass
  fi
else
  report 'reaches an allowed host' fail "$output
$(tail -n 8 "$work/refused.log")"
fi

echo '== Limited network (only the app proxy and API ports)'
# Two services outside; the rules the app passes open the first one only.
listener='const s=require("net").createServer(c=>{c.on("error",()=>{});c.end()});s.listen(0,"127.0.0.1",()=>require("fs").writeFileSync(process.argv[1],String(s.address().port)))'
node -e "$listener" "$work/allowed.port" &
allowed_server=$!
node -e "$listener" "$work/other.port" &
other_server=$!
for _ in $(seq 50); do [ -s "$work/allowed.port" ] && [ -s "$work/other.port" ] && break; sleep 0.1; done
allowed_port="$(cat "$work/allowed.port")"
other_port="$(cat "$work/other.port")"
only=(--net "allow out tcp loopback port $allowed_port")
dial='const c=require("net").connect(Number(process.argv[1]),"127.0.0.1");c.on("connect",()=>process.exit(0));c.on("error",e=>{console.error(e.code);process.exit(1)})'
reaches() { # reaches <name> -- command...
  local name="$1" output; shift 2
  if output="$(confined "${only[@]}" -- "$@" 2>&1)"; then report "$name" pass; else report "$name" fail "$output
$(tail -n 8 "$work/refused.log")"; fi
}
refused() { # refused <name> -- command that must NOT succeed
  local name="$1"; shift 2
  if confined "${only[@]}" -- "$@" >/dev/null 2>&1; then
    report "$name" fail 'NOT BLOCKED'
    leaks=$((leaks + 1))
  else
    report "$name" pass
  fi
}
reaches 'reaches the allowed port' -- node -e "$dial" "$allowed_port"
reaches 'a static program reaches it too' -- "$work/project/static" connect "$allowed_port"
refused 'cannot reach another local port' -- node -e "$dial" "$other_port"
refused 'nor can a static program' -- "$work/project/static" connect "$other_port"
refused 'cannot reach the internet directly' -- node -e "$(fetch https://registry.npmjs.org/left-pad)"
kill "$allowed_server" "$other_server"

echo '== Cost'
cat >"$work/project/bench.js" <<'EOF'
const fs = require('fs');
fs.mkdirSync('bench', { recursive: true });
for (let i = 0; i < 5000; i++) fs.writeFileSync(`bench/${i}`, 'x');
for (let i = 0; i < 5000; i++) { fs.statSync(`bench/${i}`); fs.readFileSync(`bench/${i}`); }
fs.rmSync('bench', { recursive: true });
EOF
milliseconds() { local start; start=$(date +%s%N); "$@" >/dev/null 2>&1; echo $((($(date +%s%N) - start) / 1000000)); }
if output="$(confined -- node bench.js 2>&1)"; then
  plain=$(cd "$work/project" && milliseconds node bench.js)
  inside=$(milliseconds confined -- node bench.js)
  echo "5000 files written, read and removed: ${plain} ms outside, ${inside} ms inside"
  printf '\n5000 files written, read and removed: %s ms outside, %s ms inside.\n' "$plain" "$inside" >>"$summary"
else
  report 'file-heavy work' fail "$output"
fi

[ -n "${GITHUB_STEP_SUMMARY:-}" ] && cat "$summary" >>"$GITHUB_STEP_SUMMARY"
rm -rf "$work"
if [ "$leaks" -gt 0 ]; then echo "$leaks containment failures"; exit 1; fi
