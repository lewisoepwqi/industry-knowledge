#!/bin/sh
set -eu
# Run in repository root with Python 3.13 + rdflib==7.1.4 + pandas==2.2.3
# Arguments are paths to the two pinned, unmodified source files.
d=docs/research/best-practices/spikes/knowledge
"${PYTHON:-python3}" "$d/sp01.py"
"${PYTHON:-python3}" "$d/sp02.py" "$1" "$2"
node --test --test-name-pattern='改 binding.relationship' spec/v1/tests/p2a-02-hashes.test.mjs
