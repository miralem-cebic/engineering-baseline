#!/usr/bin/env bash
# Compile the firmware with the pinned ESPHome version. Does not flash.
set -euo pipefail
cd "$(dirname "$0")"
. ./versions.conf

docker run --rm -v "$PWD":/config "$ESPHOME_IMAGE" compile "${1:-device.yaml}"
