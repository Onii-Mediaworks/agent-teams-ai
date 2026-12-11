#!/usr/bin/env bash
# Runs a build of this app for developing this app, apart from any real
# installation: its own home folder (accounts, teams, settings and a checkout
# of the code), the network, and none of your other files.
#
#   scripts/fork/workbench.sh             open the app
#   scripts/fork/workbench.sh --shell     a terminal inside it, to sign in to tools
#
# Expects an unpacked "fork preview" build in <workspace>/.workbench/build.
# The network is the host's, so services listening on this machine are reachable.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
workspace="$(dirname "$repo")"
root="$workspace/.workbench"
build="$root/build"
home="$root/home"
checkout="$home/agent-teams-ai"
toolchain="$workspace/.toolchain"
node_bin="$toolchain/node-v$(tr -d '[:space:]v' <"$repo/.nvmrc")-linux-x64/bin"

[[ -x "$build/app/agent-teams-ai" ]] || { echo "workbench: no build in $build" >&2; exit 66; }
mkdir -p "$home/.local/bin"

if [[ ! -d "$checkout/.git" ]]; then
  git clone --branch testing-ui https://github.com/Onii-Mediaworks/agent-teams-ai.git "$checkout"
  git -C "$checkout" remote add upstream https://github.com/777genius/agent-teams-ai.git
  git -C "$checkout" remote set-url --push upstream DISABLED_do_not_push_upstream
fi

runtime="/run/user/$(id -u)"
inside=(--setenv XDG_RUNTIME_DIR "$runtime")
if [[ -n "${WAYLAND_DISPLAY:-}" && -S "$runtime/$WAYLAND_DISPLAY" ]]; then
  inside+=(--ro-bind "$(readlink -f "$runtime/$WAYLAND_DISPLAY")" "$runtime/$WAYLAND_DISPLAY"
    --setenv WAYLAND_DISPLAY "$WAYLAND_DISPLAY")
fi
if [[ -n "${DISPLAY:-}" && -d /tmp/.X11-unix ]]; then
  inside+=(--ro-bind /tmp/.X11-unix /tmp/.X11-unix --setenv DISPLAY "$DISPLAY")
  if [[ -n "${XAUTHORITY:-}" && -f "$XAUTHORITY" ]]; then
    inside+=(--ro-bind "$XAUTHORITY" "$home/.Xauthority" --setenv XAUTHORITY "$home/.Xauthority")
  fi
fi
for device in /dev/dri /dev/nvidia*; do
  [[ -e "$device" ]] && inside+=(--dev-bind "$device" "$device")
done
# Often a link into /run, and without it nothing can look up an address.
resolv="$(readlink -f /etc/resolv.conf)"
[[ "$resolv" == /run/* ]] && inside+=(--ro-bind "$resolv" "$resolv")
[[ -d "$toolchain" ]] && inside+=(--ro-bind "$toolchain" "$toolchain")

if [[ "${1:-}" == "--shell" ]]; then
  shift
  command=(bash "$@")
else
  # Chromium's own sandbox cannot nest inside this one.
  command=("$build/app/agent-teams-ai" --no-sandbox --ozone-platform-hint=auto)
fi

exec bwrap \
  --ro-bind / / --dev /dev --proc /proc \
  --tmpfs /tmp --tmpfs /var/tmp --tmpfs /run --tmpfs /home --tmpfs /var/home \
  --bind "$root" "$root" \
  --unshare-pid --die-with-parent \
  --clearenv \
  --setenv HOME "$home" \
  --setenv PATH "$home/.local/bin:$toolchain/global/bin:$node_bin:/usr/local/bin:/usr/bin:/bin" \
  --setenv LANG "${LANG:-C.UTF-8}" \
  --setenv TERM "${TERM:-xterm-256color}" \
  --setenv AGENT_TEAMS_SANDBOX_LAUNCHER "$build/sandbox/team-sandbox" \
  "${inside[@]}" \
  --chdir "$home" \
  -- "${command[@]}"
