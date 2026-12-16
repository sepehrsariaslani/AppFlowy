#!/usr/bin/env bash
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "$0")" && pwd)"
SOURCE_DIR="$SERVICE_DIR/.cache/transcribe.cpp"
BUILD_DIR="$SOURCE_DIR/build"
BINARY="$BUILD_DIR/bin/transcribe-cli"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This setup helper currently targets macOS." >&2
  exit 1
fi
if ! command -v cmake >/dev/null 2>&1; then
  echo "CMake is required. Install it with: brew install cmake" >&2
  exit 1
fi
if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg is required for browser-recorded audio. Install it with: brew install ffmpeg" >&2
  exit 1
fi

if [[ ! -x "$BINARY" ]]; then
  if [[ ! -d "$SOURCE_DIR/.git" ]]; then
    mkdir -p "$(dirname "$SOURCE_DIR")"
    git clone --depth 1 https://github.com/handy-computer/transcribe.cpp.git "$SOURCE_DIR"
  fi
  cmake -S "$SOURCE_DIR" -B "$BUILD_DIR" -DCMAKE_BUILD_TYPE=Release \
    -DTRANSCRIBE_METAL=ON -DTRANSCRIBE_BUILD_TESTS=OFF
  cmake --build "$BUILD_DIR" --target transcribe-cli -j 4
fi

python3 -m venv "$SERVICE_DIR/.venv"
"$SERVICE_DIR/.venv/bin/pip" install -r "$SERVICE_DIR/requirements.txt"
echo "Local ASR runtime ready: $BINARY"
echo "Set APPFLOWY_ASR_MODEL_PATH and APPFLOWY_ASR_API_TOKEN, then run services/local-meeting-asr/run-local.sh"
