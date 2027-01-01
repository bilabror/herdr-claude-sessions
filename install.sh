#!/bin/sh
# Copies the mod into Herdr's folder (updating it if it's there) and adds the layout if it's missing.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
app=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
[ -d "$app" ] || { echo "No Herdr folder at $app. Start Herdr once first." >&2; exit 1; }

mkdir -p "$app/mods/claude-sessions" "$app/layouts"
cp "$here"/mods/claude-sessions/* "$app/mods/claude-sessions/"
if [ -e "$app/layouts/herdr-sessions.json" ]; then
  echo "Kept your layouts/herdr-sessions.json."
else
  cp "$here/layouts/herdr-sessions.json" "$app/layouts/"
fi
herdr-app check "$app/mods/claude-sessions"
echo "Installed. Show it with: herdr-app do layout.switch '{\"name\":\"herdr-sessions\"}'"
