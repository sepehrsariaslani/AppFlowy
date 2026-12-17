"""Local GGUF ASR adapter for AppFlowy Web meetings and dictation."""

from __future__ import annotations

import json
import io
import os
import shutil
import subprocess
import sys
import tempfile
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any


MAX_UPLOAD_BYTES = 25 * 1024 * 1024
SAMPLE_RATE = 16_000
SUPPORTED_AUDIO_SUFFIXES = {'.wav', '.mp3', '.mp4', '.m4a', '.webm', '.ogg', '.flac'}


@dataclass(frozen=True)
class RuntimeConfig:
    token: str
    model_path: Path
    transcribe_cli_path: Path
    compute_backend: str = "auto"
    model_directory: Path | None = None
    ffmpeg_path: str = "ffmpeg"
    admin_settings_path: Path | None = None


class ASRUnavailable(RuntimeError):
    """The local model or inference executable is not ready."""


class ASRFailure(RuntimeError):
    """Local inference failed without returning partial user content."""


def load_config() -> RuntimeConfig:
    token = os.environ.get("APPFLOWY_ASR_API_TOKEN", "")
    if len(token) < 24:
        raise RuntimeError("Set APPFLOWY_ASR_API_TOKEN to a random secret of at least 24 characters")
    model = os.environ.get("APPFLOWY_ASR_MODEL_PATH", "")
    model_directory = os.environ.get("APPFLOWY_ASR_MODEL_DIR", "")
    binary = os.environ.get("APPFLOWY_ASR_TRANSCRIBE_CLI_PATH", "")
    if bool(model) == bool(model_directory) or not binary:
        raise RuntimeError(
            "Set exactly one of APPFLOWY_ASR_MODEL_PATH or APPFLOWY_ASR_MODEL_DIR, "
            "and set APPFLOWY_ASR_TRANSCRIBE_CLI_PATH"
        )
    model_path = Path(model or model_directory).expanduser().resolve()
    if sys.platform == "darwin":
        default_settings_path = Path.home() / "Library" / "Application Support" / "AppFlowy" / "local-meeting-asr" / "admin-settings.json"
    else:
        config_home = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")).expanduser()
        default_settings_path = config_home / "appflowy" / "local-meeting-asr" / "admin-settings.json"
    return RuntimeConfig(
        token=token,
        model_path=model_path,
        transcribe_cli_path=Path(binary).expanduser().resolve(),
        compute_backend=os.environ.get("APPFLOWY_ASR_COMPUTE_BACKEND", "auto"),
        model_directory=Path(model_directory).expanduser().resolve() if model_directory else None,
        ffmpeg_path=os.environ.get("APPFLOWY_ASR_FFMPEG_PATH", "ffmpeg"),
        admin_settings_path=Path(os.environ.get("APPFLOWY_ASR_ADMIN_SETTINGS_PATH", default_settings_path)).expanduser().resolve(),
    )


def available_models(config: RuntimeConfig) -> list[tuple[str, Path]]:
    if config.model_directory is not None:
        if not config.model_directory.is_dir():
            return []
        root = config.model_directory.resolve()
        models: list[tuple[str, Path]] = []
        for path in sorted(root.rglob("*")):
            if not path.is_file() or path.suffix.lower() != ".gguf":
                continue
            resolved_path = path.resolve()
            try:
                resolved_path.relative_to(root)
            except ValueError:
                continue
            models.append((path.relative_to(root).as_posix(), resolved_path))
        return models
    if config.model_path.is_file() and config.model_path.suffix.lower() == ".gguf":
        return [(config.model_path.name, config.model_path)]
    return []


def is_ready(config: RuntimeConfig) -> bool:
    return (
        bool(available_models(config))
        and config.transcribe_cli_path.is_file()
        and os.access(config.transcribe_cli_path, os.X_OK)
    )


def load_model_policy(config: RuntimeConfig) -> dict[str, Any]:
    """Return the admin-selected user model allowlist and default model."""
    model_ids = [model_id for model_id, _ in available_models(config)]
    if not model_ids:
        return {"enabled_models": [], "default_model": ""}

    path = config.admin_settings_path
    stored: dict[str, Any] = {}
    if path is not None:
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                stored = loaded
        except (OSError, json.JSONDecodeError):
            pass

    raw_enabled = stored.get("enabled_models")
    enabled_models = [model_id for model_id in raw_enabled if isinstance(model_id, str) and model_id in model_ids] \
        if isinstance(raw_enabled, list) else model_ids
    if not enabled_models:
        enabled_models = model_ids
    default_model = stored.get("default_model")
    if not isinstance(default_model, str) or default_model not in enabled_models:
        default_model = enabled_models[0]
    return {"enabled_models": enabled_models, "default_model": default_model}


def save_model_policy(config: RuntimeConfig, enabled_models: list[str], default_model: str) -> dict[str, Any]:
    available = {model_id for model_id, _ in available_models(config)}
    unique_enabled = list(dict.fromkeys(enabled_models))
    if not unique_enabled or any(model_id not in available for model_id in unique_enabled):
        raise ValueError("Select at least one installed model")
    if default_model not in unique_enabled:
        raise ValueError("The default model must be enabled for users")
    if config.admin_settings_path is None:
        raise ValueError("Admin settings storage is not configured")

    path = config.admin_settings_path
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    descriptor, temporary_name = tempfile.mkstemp(prefix=".admin-settings-", suffix=".tmp", dir=path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as output:
            json.dump({"enabled_models": unique_enabled, "default_model": default_model}, output, ensure_ascii=False)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary_name, path)
    except Exception:
        try:
            os.unlink(temporary_name)
        except OSError:
            pass
        raise
    return {"enabled_models": unique_enabled, "default_model": default_model}


def validate_pcm_wav(payload: bytes) -> float:
    """Accept only bounded mono PCM16/16kHz WAV files produced by the web client."""
    if not 44 <= len(payload) <= MAX_UPLOAD_BYTES:
        raise ValueError("Invalid audio size")
    try:
        with wave.open(io.BytesIO(payload), "rb") as reader:
            if (
                reader.getnchannels() != 1
                or reader.getsampwidth() != 2
                or reader.getframerate() != SAMPLE_RATE
                or reader.getcomptype() != "NONE"
            ):
                raise ValueError("Audio must be mono PCM16 at 16 kHz")
            duration = reader.getnframes() / SAMPLE_RATE
            if not 0.1 <= duration <= 180:
                raise ValueError("Audio chunk duration is outside the supported range")
            return duration
    except (wave.Error, EOFError) as exc:
        raise ValueError("Invalid PCM WAV file") from exc


def transcribe(
    payload: bytes,
    language: str | None,
    config: RuntimeConfig,
    suffix: str = '.wav',
    model_id: str | None = None,
) -> dict:
    if not is_ready(config):
        raise ASRUnavailable("The configured local model is not ready")
    if suffix not in SUPPORTED_AUDIO_SUFFIXES or not 1 <= len(payload) <= MAX_UPLOAD_BYTES:
        raise ValueError("Unsupported or oversized audio file")
    models = dict(available_models(config))
    selected_id = model_id or next(iter(models))
    model_path = models.get(selected_id)
    if model_path is None:
        raise ValueError("The selected local model is not available")
    with tempfile.TemporaryDirectory(prefix="appflowy-meeting-asr-") as temp_dir:
        root = Path(temp_dir)
        source_audio = root / f"source{suffix}"
        audio = root / "audio.wav"
        batch = root / "audio.list"
        source_audio.write_bytes(payload)
        if suffix == '.wav':
            duration = validate_pcm_wav(payload)
            audio.write_bytes(payload)
        else:
            if shutil.which(config.ffmpeg_path) is None and not Path(config.ffmpeg_path).is_file():
                raise ASRUnavailable("FFmpeg is required to decode browser audio formats")
            try:
                converted = subprocess.run(
                    [
                        config.ffmpeg_path,
                        "-nostdin",
                        "-hide_banner",
                        "-loglevel",
                        "error",
                        "-i",
                        str(source_audio),
                        "-map",
                        "0:a:0",
                        "-t",
                        "181",
                        "-ac",
                        "1",
                        "-ar",
                        str(SAMPLE_RATE),
                        "-c:a",
                        "pcm_s16le",
                        "-f",
                        "wav",
                        str(audio),
                    ],
                    capture_output=True,
                    text=True,
                    check=False,
                    timeout=120,
                    stdin=subprocess.DEVNULL,
                )
            except (OSError, subprocess.TimeoutExpired) as exc:
                raise ASRFailure("Browser audio could not be decoded locally") from exc
            if converted.returncode != 0 or not audio.is_file():
                raise ValueError("Unsupported or invalid audio content")
            converted_payload = audio.read_bytes()
            duration = validate_pcm_wav(converted_payload)
        batch.write_text(str(audio.resolve()) + "\n", encoding="utf-8")
        command = [
            str(config.transcribe_cli_path),
            "-q",
            "-m",
            str(model_path),
            "--backend",
            config.compute_backend,
            "--timestamps",
            "none",
            "--batch",
            str(batch),
            "--batch-jsonl",
        ]
        # Qwen3-ASR performs its own 30-language detection and rejects the
        # forced-language hint accepted by several other model families.
        if language and "qwen3-asr" not in model_path.name.lower():
            command.extend(["--language", language])
        try:
            result = subprocess.run(
                command,
                capture_output=True,
                text=True,
                check=False,
                timeout=max(180, round((duration or 15) * 12)),
                stdin=subprocess.DEVNULL,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise ASRFailure("Local ASR inference could not run") from exc
        if result.returncode != 0:
            raise ASRFailure("Local ASR inference failed")
        try:
            records = [json.loads(line) for line in result.stdout.splitlines() if line.strip()]
            rows = [record for record in records if isinstance(record, dict) and record.get("file")]
            if len(rows) != 1 or rows[0].get("error"):
                raise ValueError("Invalid ASR output")
            text = rows[0].get("text")
            if not isinstance(text, str):
                raise ValueError("Invalid ASR transcript")
            raw_text = rows[0].get("raw_text")
            return {
                "raw_text": raw_text.strip() if isinstance(raw_text, str) else text.strip(),
                "clean_text": text.strip(),
                "model": model_path.name,
            }
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            raise ASRFailure("Local ASR returned an invalid response") from exc
