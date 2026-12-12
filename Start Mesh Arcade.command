#!/bin/sh
cd "$(dirname "$0")" || exit 1
port="${PORT:-4173}"
url="http://127.0.0.1:$port"
open_app() {
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -a "Google Chrome" "$url"
  else
    open "$url"
  fi
}
ready() {
  [ "$(curl -fsS --max-time 1 "$url/api/capabilities" 2>/dev/null)" = '{"tcp":true}' ]
}
if ready; then
  open_app
  exit 0
fi
runtime="$(command -v node)"
if [ -z "$runtime" ] && [ -x "/Applications/ChatGPT.app/Contents/Resources/node" ]; then
  runtime="/Applications/ChatGPT.app/Contents/Resources/node"
fi
if [ -z "$runtime" ]; then
  echo "Install Node.js 20 or later, then open this launcher again."
  exit 1
fi
"$runtime" server.mjs &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null' EXIT
trap 'exit 0' HUP INT TERM
attempts=0
while ! ready; do
  kill -0 "$server_pid" 2>/dev/null || exit 1
  attempts=$((attempts + 1))
  [ "$attempts" -lt 80 ] || exit 1
  sleep 0.1
done
open_app
wait "$server_pid"
