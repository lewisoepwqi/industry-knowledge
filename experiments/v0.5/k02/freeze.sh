#!/usr/bin/env bash
set -euo pipefail
root=$(realpath "$1")
study=$(cd "$(dirname "$0")" && pwd)
failed=0
while IFS=$'\t' read -r id publisher period format url; do
  file="$root/$id.pdf"
  if ! test -s "$file"; then
    if curl --fail --silent --show-error --max-time 45 --max-filesize 33554432 \
       --user-agent 'Industry Knowledge Engine research (local evaluation)' "$url" --output "$file.part" &&
       test "$(head -c 5 "$file.part")" = '%PDF-'; then
      mv "$file.part" "$file"
    else
      echo "Source unavailable: $id" >&2
      failed=1
      continue
    fi
  fi
  (cd "$root" && sha256sum -- "$id.pdf")
done < "${2:-$study/sources.tsv}"
exit "$failed"
