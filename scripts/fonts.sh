#!/bin/sh
# Cuts the two web fonts from Commissioner's variable font. Needs fonttools and brotli. Usage: fonts.sh Commissioner.ttf
set -e
OUT="$(cd "$(dirname "$0")/../public/fonts" && pwd)"; TMP="$(mktemp -d)"
U='U+0020-024F,U+0259,U+02B0-02DD,U+0300-0328,U+0370-03FF,U+0400-052F,U+1E00-1EFF,U+2010-2044,U+20AC,U+2116,U+2122,U+2190-2193,U+2212'
fonttools varLib.instancer "$1" FLAR=100 VOLM=100 slnt=0 wght=400:900 -o "$TMP/display.ttf" -q
fonttools varLib.instancer "$1" FLAR=0 VOLM=0 slnt=0 wght=400:700 -o "$TMP/text.ttf" -q
for x in display text; do pyftsubset "$TMP/$x.ttf" --unicodes="$U" --layout-features='*' --flavor=woff2 --output-file="$OUT/firstnight-$x.woff2"; done
