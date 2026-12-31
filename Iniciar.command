#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0])<24?1:0)' ; then
 echo "Instala Node.js 24 o superior desde nodejs.org y vuelve a abrir este archivo."
 exit 1
fi
npm ci && npm run build || exit 1
(sleep 2; open 'http://127.0.0.1:8787/?game=carrera') &
npm start
