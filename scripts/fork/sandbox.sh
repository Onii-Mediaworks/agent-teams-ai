#!/usr/bin/env bash
# Run a command in an isolated development sandbox (Linux, requires bubblewrap).
#
# Only the workspace directory (the parent of this checkout) is visible and
# writable. The real home directory, /tmp, /run, other processes and, unless
# --net is given, the network are all hidden. This keeps builds and tests away
# from any Agent Teams installation running on the same machine.
#
# Usage: scripts/fork/sandbox.sh [--net] <command> [args...]
#   --net   allow network access (needed for dependency installation only).
#           Note: this also exposes the host's loopback ports.
#
# Expects Node (see .nvmrc) unpacked under <workspace>/.toolchain/.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd -P)"
workspace="$(dirname "$repo")"
toolchain="$workspace/.toolchain"
devhome="$workspace/.devhome"
node_version="$(tr -d '[:space:]v' < "$repo/.nvmrc")"
node_bin="$toolchain/node-v${node_version}-linux-x64/bin"

net_args=(--unshare-net)
if [[ "${1:-}" == "--net" ]]; then
  net_args=()
  shift
fi

if [[ $# -eq 0 ]]; then
  sed -n '2,15p' "${BASH_SOURCE[0]}" >&2
  exit 64
fi
if [[ ! -x "$node_bin/node" ]]; then
  echo "sandbox: Node $node_version not found at $node_bin" >&2
  exit 69
fi
mkdir -p "$devhome"

resolv_args=()
resolv_target="$(readlink -f /etc/resolv.conf)"
if [[ "$resolv_target" == /run/* ]]; then
  resolv_args=(--ro-bind "$resolv_target" "$resolv_target")
fi

exec bwrap \
  --ro-bind / / --dev /dev --proc /proc \
  --tmpfs /tmp --tmpfs /var/tmp --tmpfs /run \
  --tmpfs /home --tmpfs /var/home \
  --bind "$workspace" "$workspace" \
  "${resolv_args[@]}" \
  --unshare-pid "${net_args[@]}" --die-with-parent --new-session \
  --clearenv \
  --setenv HOME "$devhome" \
  --setenv PATH "$toolchain/global/bin:$node_bin:/usr/local/bin:/usr/bin:/bin" \
  --setenv LANG C.UTF-8 \
  --setenv TERM "${TERM:-dumb}" \
  --setenv CI "${CI:-true}" \
  --chdir "$PWD" \
  -- "$@"
