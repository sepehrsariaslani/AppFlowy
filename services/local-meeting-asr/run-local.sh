#!/usr/bin/env bash
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "$0")" && pwd)"
: "${APPFLOWY_ASR_API_TOKEN:?Set APPFLOWY_ASR_API_TOKEN to a random secret of at least 24 characters}"
: "${APPFLOWY_ASR_TRANSCRIBE_CLI_PATH:?Set APPFLOWY_ASR_TRANSCRIBE_CLI_PATH to transcribe-cli}"
if [[ -z "${APPFLOWY_ASR_MODEL_PATH:-}" && -z "${APPFLOWY_ASR_MODEL_DIR:-}" ]]; then
  echo "Set APPFLOWY_ASR_MODEL_PATH to one GGUF file or APPFLOWY_ASR_MODEL_DIR to a folder of GGUF models." >&2
  exit 1
fi
PYTHON="$SERVICE_DIR/.venv/bin/python"
if [[ ! -x "$PYTHON" ]]; then
  echo "Local Python environment not found. Run services/local-meeting-asr/setup-macos.sh first." >&2
  exit 1
fi

"$PYTHON" -m uvicorn appflowy_asr.app:app --app-dir "$SERVICE_DIR" --host 127.0.0.1 --port "${APPFLOWY_ASR_PORT:-8766}" --workers 1
