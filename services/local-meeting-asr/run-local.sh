#!/usr/bin/env bash
set -euo pipefail

SERVICE_DIR="$(cd "$(dirname "$0")" && pwd)"

if [[ "$(uname -s)" == "Darwin" ]]; then
  DEFAULT_ASR_ENV_FILE="$HOME/Library/Application Support/AppFlowy/local-meeting-asr/asr.env"
else
  DEFAULT_ASR_ENV_FILE="${XDG_CONFIG_HOME:-$HOME/.config}/appflowy/local-meeting-asr/asr.env"
fi
ASR_ENV_FILE="${APPFLOWY_ASR_ENV_FILE:-$DEFAULT_ASR_ENV_FILE}"
if [[ -f "$ASR_ENV_FILE" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    line="${line#export }"
    [[ "$line" == *=* ]] || continue
    key="${line%%=*}"
    value="${line#*=}"
    [[ "$key" =~ ^APPFLOWY_ASR_[A-Z0-9_]+$ ]] || continue
    value="${value%"${value##*[![:space:]]}"}"
    if (( ${#value} >= 2 )); then
      first="${value:0:1}"
      last="${value: -1}"
      if [[ ( "$first" == "\"" && "$last" == "\"" ) || ( "$first" == "'" && "$last" == "'" ) ]]; then
        value="${value:1:${#value}-2}"
      fi
    fi
    if [[ -z "${!key+x}" ]]; then
      export "$key=$value"
    fi
  done < "$ASR_ENV_FILE"
  echo "Loaded local ASR settings from $ASR_ENV_FILE"
fi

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
