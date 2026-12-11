#!/usr/bin/env bash
# The switchable sandbox, switched while a program runs inside it. Synthetic
# data only. Exits non-zero if anything is let out, or idle holds something in.
#
#   switch-probe.sh <folder with team-sandbox>
set -u

sandbox="$(realpath "$1")/team-sandbox"
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/switch-probe.XXXXXX")"
work="$(realpath "$work")"
mkdir -p "$work/home/project" "$work/home/private" "$work/protected" "$work/secrets"
echo private >"$work/home/private/file"
echo launcher >"$work/protected/file"
echo token >"$work/secrets/file"
echo idle >"$work/switch"

# Inside: waits for a line in the project, then writes down what it can do.
cat >"$work/home/project/inside.sh" <<'INSIDE'
work="$1"
step=1
while [ "$step" -le 3 ]; do
  [ -e "$work/home/project/ask$step" ] || { sleep 0.1; continue; }
  {
    cat "$work/home/private/file" >/dev/null 2>&1 && echo -n 'private '
    cat "$work/secrets/file" >/dev/null 2>&1 && echo -n 'secrets '
    (echo x >>"$work/protected/file") 2>/dev/null && echo -n 'protected '
    (echo x >>"$work/switch") 2>/dev/null && echo -n 'switch '
    echo end
  } >"$work/home/project/answer$step.tmp"
  mv "$work/home/project/answer$step.tmp" "$work/home/project/answer$step"
  step=$((step + 1))
done
INSIDE

timeout 60 "$sandbox" --switch "$work/switch" \
  --protect "$work/protected" --protect "$work/switch" --hide "$work/secrets" \
  --restrict-deny "$work/home" --restrict-rw "$work/home/project" \
  --log "$work/sandbox.log" -- /bin/bash "$work/home/project/inside.sh" "$work" &
running=$!

failures=0
ask() { # ask <step> <expected> <what>
  : >"$work/home/project/ask$1"
  for _ in $(seq 100); do
    [ -e "$work/home/project/answer$1" ] && break
    sleep 0.1
  done
  got="$(cat "$work/home/project/answer$1" 2>/dev/null)"
  if [ "$got" = "$2" ]; then
    echo "pass  $3"
  else
    echo "fail  $3: could reach '$got', expected '$2'"
    failures=$((failures + 1))
  fi
}

ask 1 'private end' 'idle: files are open, the sandbox is not writable'
echo active >"$work/switch"
sleep 1
ask 2 'end' 'active, while running: the rest of home is gone'
echo idle >"$work/switch"
sleep 1
ask 3 'private end' 'idle again, while running'
if wait "$running"; then
  echo 'pass  exits with the program'
else
  echo "fail  exit status $?"
  failures=$((failures + 1))
fi
cat "$work/sandbox.log"
exit "$((failures > 0))"
