#!/usr/bin/env bash
# Compile the tests with every warning as an error, then run them under the address and undefined behaviour sanitizers.
set -euo pipefail
cd "$(dirname "$0")"

OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
"${CXX:-c++}" -std=c++20 -Wall -Wextra -Wshadow -Wconversion -Werror \
  -fsanitize=address,undefined -fno-sanitize-recover=all ./*.cpp -o "$OUT/tests"
"$OUT/tests"
