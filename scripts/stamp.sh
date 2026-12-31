#!/bin/sh
# Run after changing app.js or style.css so browsers fetch the new copy.
cd "$(dirname "$0")/.." || exit 1
V=$(cat app.js style.css | shasum | cut -c1-8)
sed -i.bak -E "s#(style\.css|app\.js)\?v=[0-9a-f]+#\1?v=$V#g" index.html && rm index.html.bak
