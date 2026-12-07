#!/bin/sh
# Runs the tests, then zips only the files the extension needs into dist/ for the Chrome Web Store.
set -e
cd "$(dirname "$0")"
node test.mjs
v=$(node -p "require('./manifest.json').version")
out="dist/tab-audio-recorder-$v.zip"
mkdir -p dist && rm -f "$out"
zip -qr "$out" manifest.json *.html *.js style.css icons vendor
echo "$out"
