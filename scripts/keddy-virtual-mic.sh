#!/usr/bin/env bash
# Adds a "Keddy Microphone" input to Linux (PipeWire) so desktop apps such as
# Zoom can use Keddy's processed audio. Affects only the current user.
#
#   scripts/keddy-virtual-mic.sh install | uninstall | status
#
# The extension plays processed audio into the "Keddy Output" sink; the
# "Keddy Microphone" source exposes that sink's monitor as an ordinary input.
# The extension finds the sink by its description (VIRTUAL_SINK_LABEL).
set -euo pipefail

SINK=keddy_output
SOURCE=keddy_microphone
CONF_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/pipewire/pipewire-pulse.conf.d"
CONF="$CONF_DIR/50-keddy.conf"

module_ids() {
  pactl list short modules | awk -v a="sink_name=$SINK" -v b="source_name=$SOURCE" \
    'index($0, a) || index($0, b) { print $1 }'
}

unload() {
  local id
  for id in $(module_ids | sort -rn); do pactl unload-module "$id"; done
}

is_active() {
  pactl list short sinks | grep -qw "$SINK" && pactl list short sources | grep -qw "$SOURCE"
}

case "${1:-}" in
  install)
    if ! pactl info | grep -q 'PipeWire'; then
      echo "This script needs PipeWire with its PulseAudio server." >&2
      exit 1
    fi
    # Load again at every login
    mkdir -p "$CONF_DIR"
    cat > "$CONF" <<EOF
# Created by Keddy: scripts/keddy-virtual-mic.sh
pulse.cmd = [
  { cmd = "load-module" args = "module-null-sink sink_name=$SINK channels=2 rate=48000 sink_properties='device.description=\"Keddy Output\" priority.session=1'" flags = [ nofail ] }
  { cmd = "load-module" args = "module-remap-source master=$SINK.monitor source_name=$SOURCE source_properties='device.description=\"Keddy Microphone\" priority.session=1'" flags = [ nofail ] }
]
EOF
    # Load now, without restarting audio
    unload
    pactl load-module module-null-sink "sink_name=$SINK" channels=2 rate=48000 \
      "sink_properties='device.description=\"Keddy Output\" priority.session=1'" >/dev/null
    pactl load-module module-remap-source "master=$SINK.monitor" "source_name=$SOURCE" \
      "source_properties='device.description=\"Keddy Microphone\" priority.session=1'" >/dev/null
    is_active && echo "Installed. Choose \"Keddy Microphone\" in Zoom's audio settings."
    ;;
  uninstall)
    unload
    rm -f "$CONF"
    echo "Removed."
    ;;
  status)
    if is_active; then echo "active"; else echo "not active"; exit 1; fi
    ;;
  *)
    echo "Usage: $0 install | uninstall | status" >&2
    exit 2
    ;;
esac
