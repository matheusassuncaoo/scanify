#!/bin/sh
# Confere uma instalação: sh deploy/check.sh https://endereco  (use CURL_OPTS=-k para certificado de teste)
set -eu
url=${1:-http://localhost:8080}
fail() { echo "FALHOU: $1"; exit 1; }
get() { curl -fsS ${CURL_OPTS:-} "$@"; }
head=$(get -D - -o /dev/null "$url/")
for rule in "connect-src 'self'" "frame-ancestors 'none'" "nosniff" "no-referrer"; do echo "$head" | grep -qi -- "$rule" || fail "cabeçalho $rule"; done
get "$url/" | grep -q '<title>Scanify' || fail "página inicial"
get "$url/apresentacao.html" -o /dev/null || fail "apresentação"
type() { get -o /dev/null -w '%{content_type}' "$url/$1"; }
type sw.js | grep -q javascript || fail "tipo de sw.js"
type manifest.webmanifest | grep -q manifest || fail "tipo do manifesto"
type pdf/wasm/openjpeg.wasm | grep -q 'application/wasm' || fail "tipo de wasm"
worker=$(get "$url/sw.js" | grep -oE 'assets/pdf\.worker[^"]*\.mjs' | head -1)
[ -z "$worker" ] || type "$worker" | grep -q javascript || fail "tipo de mjs"
get -D - -o /dev/null "$url/ocr/por.traineddata.gz" | grep -qi '^content-encoding' && fail "modelo de OCR recomprimido"
code=$(curl -s ${CURL_OPTS:-} -o /dev/null -w '%{http_code}' -X POST -d teste "$url/")
[ "$code" -ge 400 ] || fail "servidor aceitou envio de dados"
[ "$(curl -s ${CURL_OPTS:-} -o /dev/null -w '%{http_code}' "$url/nao-existe")" = 404 ] || fail "página inexistente"
echo "Instalação correta: $url"
