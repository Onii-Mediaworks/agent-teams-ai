#!/usr/bin/env bash
# Opens a preview build (the "fork preview" workflow's artifact) apart from any
# real installation: its own home folder with one made-up team, no network, and
# none of your files. Needs bubblewrap and a desktop session.
#
#   scripts/fork/preview.sh <folder the artifact was unpacked into>
set -euo pipefail

preview="$(realpath "${1:?usage: preview.sh <unpacked preview folder>}")"
app="$preview/app"
home="$preview/home"
binary="$(find "$app" -maxdepth 1 -type f -perm -u+x ! -name '*.so*' ! -name 'chrome*' | head -n 1)"
[[ -n "$binary" ]] || { echo "preview: no program found in $app" >&2; exit 66; }

team="$home/.claude/teams/demo-team"
if [[ ! -e "$team/config.json" ]]; then
  mkdir -p "$team" "$home/demo-project"
  cat >"$team/config.json" <<JSON
{
  "name": "demo-team",
  "description": "Made-up team for looking around. It cannot be launched: there is no network.",
  "projectPath": "$home/demo-project",
  "members": [
    { "name": "team-lead", "agentType": "team-lead", "role": "Lead" },
    { "name": "alice", "role": "developer" },
    { "name": "bob", "role": "reviewer" }
  ]
}
JSON
fi

runtime="/run/user/$(id -u)"
display=(--setenv XDG_RUNTIME_DIR "$runtime")
if [[ -n "${WAYLAND_DISPLAY:-}" && -S "$runtime/$WAYLAND_DISPLAY" ]]; then
  display+=(--ro-bind "$(readlink -f "$runtime/$WAYLAND_DISPLAY")" "$runtime/$WAYLAND_DISPLAY"
    --setenv WAYLAND_DISPLAY "$WAYLAND_DISPLAY")
fi
if [[ -n "${DISPLAY:-}" && -d /tmp/.X11-unix ]]; then
  display+=(--ro-bind /tmp/.X11-unix /tmp/.X11-unix --setenv DISPLAY "$DISPLAY")
  if [[ -n "${XAUTHORITY:-}" && -f "$XAUTHORITY" ]]; then
    display+=(--ro-bind "$XAUTHORITY" "$home/.Xauthority" --setenv XAUTHORITY "$home/.Xauthority")
  fi
fi
graphics=()
for device in /dev/dri /dev/nvidia*; do
  [[ -e "$device" ]] && graphics+=(--dev-bind "$device" "$device")
done

# Chromium's own sandbox cannot nest inside this one, which already hides everything.
exec bwrap \
  --ro-bind / / --dev /dev --proc /proc "${graphics[@]}" \
  --tmpfs /tmp --tmpfs /var/tmp --tmpfs /run --tmpfs /home --tmpfs /var/home \
  --bind "$preview" "$preview" \
  --unshare-pid --unshare-net --die-with-parent \
  --clearenv \
  --setenv HOME "$home" \
  --setenv PATH /usr/local/bin:/usr/bin:/bin \
  --setenv LANG "${LANG:-C.UTF-8}" \
  --setenv AGENT_TEAMS_SANDBOX_LAUNCHER "$preview/sandbox/team-sandbox" \
  "${display[@]}" \
  --chdir "$home" \
  -- "$binary" --no-sandbox --ozone-platform-hint=auto
