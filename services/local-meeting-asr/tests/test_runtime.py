import io
import json
import tempfile
import unittest
import wave
from pathlib import Path
from subprocess import CompletedProcess
from unittest.mock import patch

from appflowy_asr.runtime import (
    ASRUnavailable,
    RuntimeConfig,
    SAMPLE_RATE,
    available_models,
    load_model_policy,
    save_model_policy,
    transcribe,
    validate_pcm_wav,
)


def wav_payload(seconds: float) -> bytes:
    frames = int(SAMPLE_RATE * seconds)
    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setnchannels(1)
        writer.setsampwidth(2)
        writer.setframerate(SAMPLE_RATE)
        writer.writeframes(b"\0\0" * frames)
    return output.getvalue()


class PCMValidationTests(unittest.TestCase):
    def test_accepts_mono_pcm16_16khz_chunks(self):
        self.assertAlmostEqual(validate_pcm_wav(wav_payload(1)), 1.0)

    def test_rejects_too_short_chunks(self):
        with self.assertRaises(ValueError):
            validate_pcm_wav(wav_payload(0.05))

    def test_rejects_stereo_audio(self):
        output = io.BytesIO()
        with wave.open(output, "wb") as writer:
            writer.setnchannels(2)
            writer.setsampwidth(2)
            writer.setframerate(SAMPLE_RATE)
            writer.writeframes(b"\0\0\0\0" * SAMPLE_RATE)
        with self.assertRaises(ValueError):
            validate_pcm_wav(output.getvalue())


class LocalInferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.model = self.root / "model.gguf"
        self.model.write_bytes(b"model")
        self.cli = self.root / "transcribe-cli"
        self.cli.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        self.cli.chmod(0o755)
        self.config = RuntimeConfig("secret" * 5, self.model, self.cli)

    def tearDown(self):
        self.temp.cleanup()

    def test_selects_only_models_inside_configured_directory(self):
        directory = self.root / "models"
        nested = directory / "nested"
        nested.mkdir(parents=True)
        (directory / "a.gguf").write_bytes(b"a")
        (nested / "b.GGUF").write_bytes(b"b")
        outside = self.root / "outside.gguf"
        outside.write_bytes(b"outside")
        (directory / "escape.gguf").symlink_to(outside)
        config = RuntimeConfig("secret" * 5, directory, self.cli, model_directory=directory)

        self.assertEqual([model_id for model_id, _ in available_models(config)], ["a.gguf", "nested/b.GGUF"])

    def test_model_policy_defaults_to_every_installed_model(self):
        directory = self.root / "models"
        directory.mkdir()
        (directory / "a.gguf").write_bytes(b"a")
        (directory / "b.gguf").write_bytes(b"b")
        config = RuntimeConfig("secret" * 5, directory, self.cli, model_directory=directory,
                               admin_settings_path=self.root / "admin-settings.json")

        self.assertEqual(load_model_policy(config), {"enabled_models": ["a.gguf", "b.gguf"], "default_model": "a.gguf"})

    def test_model_policy_persists_allowed_models_and_default(self):
        directory = self.root / "models"
        directory.mkdir()
        for model in ("a.gguf", "b.gguf"):
            (directory / model).write_bytes(b"model")
        settings_path = self.root / "admin-settings.json"
        config = RuntimeConfig("secret" * 5, directory, self.cli, model_directory=directory,
                               admin_settings_path=settings_path)

        saved = save_model_policy(config, ["b.gguf"], "b.gguf")

        self.assertEqual(saved, {"enabled_models": ["b.gguf"], "default_model": "b.gguf"})
        self.assertEqual(load_model_policy(config), saved)
        self.assertEqual(settings_path.stat().st_mode & 0o777, 0o600)

    def test_model_policy_rejects_empty_or_unavailable_selection(self):
        config = RuntimeConfig("secret" * 5, self.model, self.cli, admin_settings_path=self.root / "admin.json")

        for enabled, default in [([], "model.gguf"), (["missing.gguf"], "missing.gguf"), (["model.gguf"], "missing.gguf")]:
            with self.subTest(enabled=enabled, default=default), self.assertRaises(ValueError):
                save_model_policy(config, enabled, default)

    def test_uses_jsonl_text_and_returns_clean_and_raw_text(self):
        output = '\n'.join([
            json.dumps({"type": "batch_header", "load_ms": 1}),
            json.dumps({"file": "/tmp/audio.wav", "text": "clean words", "raw_text": "raw words"}),
        ]) + "\n"
        with patch("appflowy_asr.runtime.subprocess.run", return_value=CompletedProcess([], 0, output, "")) as run:
            result = transcribe(wav_payload(1), "fa", self.config)

        self.assertEqual(result["clean_text"], "clean words")
        self.assertEqual(result["raw_text"], "raw words")
        command = run.call_args.args[0]
        self.assertIn(str(self.model), command)
        self.assertIn("--timestamps", command)
        self.assertIn("none", command)
        self.assertIn("fa", command)

    def test_rejects_a_model_id_outside_the_allowlist(self):
        with self.assertRaises(ValueError):
            transcribe(wav_payload(1), None, self.config, model_id="../../other.gguf")

    def test_converts_browser_audio_to_local_pcm_wav_before_inference(self):
        cli_output = json.dumps({"file": "/tmp/audio.wav", "text": "hello"}) + "\n"

        def fake_run(command, **kwargs):
            if command[0] == "ffmpeg":
                Path(command[-1]).write_bytes(wav_payload(1))
                return CompletedProcess(command, 0, "", "")
            return CompletedProcess(command, 0, cli_output, "")

        with patch("appflowy_asr.runtime.shutil.which", return_value="/usr/bin/ffmpeg"), \
             patch("appflowy_asr.runtime.subprocess.run", side_effect=fake_run) as run:
            result = transcribe(b"browser audio", None, self.config, suffix=".webm")

        self.assertEqual(result["clean_text"], "hello")
        self.assertEqual(run.call_count, 2)
        self.assertEqual(run.call_args_list[1].args[0][0], str(self.cli))

    def test_requires_ffmpeg_for_browser_audio(self):
        with patch("appflowy_asr.runtime.shutil.which", return_value=None):
            with self.assertRaises(ASRUnavailable):
                transcribe(b"browser audio", None, self.config, suffix=".webm")


if __name__ == "__main__":
    unittest.main()
