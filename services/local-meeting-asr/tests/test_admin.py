import asyncio
import base64
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from appflowy_asr.app import create_app
from appflowy_asr.runtime import RuntimeConfig


class ASGITestClient:
    """Minimal in-process HTTP client so tests do not need Starlette's httpx2 extra."""

    def __init__(self, app):
        self.app = app

    def request(self, method, path, headers=None, body=b""):
        async def send_request():
            messages = []
            received = False
            header_bytes = [(key.lower().encode(), value.encode()) for key, value in (headers or {}).items()]
            scope = {
                "type": "http",
                "asgi": {"version": "3.0", "spec_version": "2.3"},
                "http_version": "1.1",
                "method": method,
                "scheme": "http",
                "path": path,
                "raw_path": path.encode(),
                "query_string": b"",
                "root_path": "",
                "headers": header_bytes,
                "client": ("testclient", 50000),
                "server": ("testserver", 80),
            }

            async def receive():
                nonlocal received
                if received:
                    return {"type": "http.disconnect"}
                received = True
                return {"type": "http.request", "body": body, "more_body": False}

            async def send(message):
                messages.append(message)

            await self.app(scope, receive, send)
            start = next(message for message in messages if message["type"] == "http.response.start")
            payload = b"".join(
                message.get("body", b"")
                for message in messages
                if message["type"] == "http.response.body"
            )

            class Response:
                status_code = start["status"]
                text = payload.decode("utf-8", errors="replace")

                @staticmethod
                def json():
                    return json.loads(payload)

            return Response()

        return asyncio.run(send_request())

    def get(self, path, headers=None):
        return self.request("GET", path, headers)

    def put_json(self, path, headers, payload):
        return self.request(
            "PUT",
            path,
            {**headers, "Content-Type": "application/json"},
            json.dumps(payload).encode(),
        )

    def post_multipart(self, path, headers, files, data):
        boundary = "appflowy-test-boundary"
        chunks = []
        for field, (filename, payload, content_type) in files.items():
            chunks.extend([
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; filename=\"{filename}\"\r\n".encode(),
                f"Content-Type: {content_type}\r\n\r\n".encode(),
                payload,
                b"\r\n",
            ])
        for field, value in data.items():
            chunks.extend([
                f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"\r\n\r\n".encode(),
                str(value).encode(),
                b"\r\n",
            ])
        chunks.append(f"--{boundary}--\r\n".encode())
        return self.request(
            "POST",
            path,
            {**headers, "Content-Type": f"multipart/form-data; boundary={boundary}"},
            b"".join(chunks),
        )

    def close(self):
        return None


class LocalASRAdminTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.models = self.root / "models"
        self.models.mkdir()
        for model in ("a.gguf", "b.gguf"):
            (self.models / model).write_bytes(b"model")
        self.cli = self.root / "transcribe-cli"
        self.cli.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        self.cli.chmod(0o755)
        self.token = "a-local-test-token-that-is-long-enough"
        self.config = RuntimeConfig(
            self.token,
            self.models,
            self.cli,
            model_directory=self.models,
            admin_settings_path=self.root / "admin-settings.json",
        )
        self.client = ASGITestClient(create_app(self.config))

    def tearDown(self):
        self.client.close()
        self.temp.cleanup()

    def admin_headers(self, username="admin", password=None):
        value = f"{username}:{password if password is not None else self.token}".encode()
        return {"Authorization": f"Basic {base64.b64encode(value).decode()}"}

    def asr_headers(self):
        return {"Authorization": f"Bearer {self.token}"}

    def test_admin_console_is_served_and_api_requires_sign_in(self):
        page = self.client.get("/admin")
        unauthorized = self.client.get("/admin/api/models")
        unauthorized_token = self.client.get("/admin/api/token")
        authorized = self.client.get("/admin/api/models", headers=self.admin_headers())

        self.assertEqual(page.status_code, 200)
        self.assertIn("مدل پیش‌فرض کاربران", page.text)
        self.assertIn("Default model for users", page.text)
        self.assertNotIn("__ADMIN_TRANSLATIONS__", page.text)
        self.assertEqual(unauthorized.status_code, 401)
        self.assertEqual(unauthorized_token.status_code, 401)
        self.assertEqual(authorized.status_code, 200)
        self.assertEqual(authorized.json()["enabled_models"], ["a.gguf", "b.gguf"])
        self.assertEqual(authorized.json()["default_model"], "a.gguf")

    def test_admin_can_limit_user_models_and_set_default(self):
        response = self.client.put_json(
            "/admin/api/models",
            self.admin_headers(),
            {"enabled_models": ["b.gguf"], "default_model": "b.gguf"},
        )

        self.assertEqual(response.status_code, 200)
        capabilities = self.client.get("/v1/capabilities", headers=self.asr_headers()).json()
        self.assertEqual(capabilities["model_id"], "b.gguf")
        self.assertEqual([model["id"] for model in capabilities["models"]], ["b.gguf"])

    def test_admin_password_override_still_allows_copying_the_api_token(self):
        with patch.dict("os.environ", {"APPFLOWY_ASR_ADMIN_PASSWORD": "separate-admin-password"}):
            client = ASGITestClient(create_app(self.config))
        try:
            wrong_password = client.get("/admin/api/models", headers=self.admin_headers())
            authorized = client.get(
                "/admin/api/token",
                headers=self.admin_headers(password="separate-admin-password"),
            )
            self.assertEqual(wrong_password.status_code, 401)
            self.assertEqual(authorized.status_code, 200)
            self.assertEqual(authorized.json()["token"], self.token)
        finally:
            client.close()

    def test_admin_rejects_disabled_or_unknown_models(self):
        empty = self.client.put_json(
            "/admin/api/models",
            self.admin_headers(),
            {"enabled_models": [], "default_model": "a.gguf"},
        )
        unknown = self.client.put_json(
            "/admin/api/models",
            self.admin_headers(),
            {"enabled_models": ["missing.gguf"], "default_model": "missing.gguf"},
        )

        self.assertEqual(empty.status_code, 422)
        self.assertEqual(unknown.status_code, 422)

        self.client.put_json(
            "/admin/api/models",
            self.admin_headers(),
            {"enabled_models": ["a.gguf"], "default_model": "a.gguf"},
        )
        disabled = self.client.post_multipart(
            "/v1/transcriptions",
            self.asr_headers(),
            {"audio": ("chunk.wav", b"audio", "audio/wav")},
            {"model": "b.gguf"},
        )

        self.assertEqual(disabled.status_code, 422)

    def test_transcription_without_model_uses_admin_default(self):
        self.client.put_json(
            "/admin/api/models",
            self.admin_headers(),
            {"enabled_models": ["a.gguf", "b.gguf"], "default_model": "b.gguf"},
        )
        with patch("appflowy_asr.app.transcribe", return_value={"clean_text": "test"}) as transcribe:
            response = self.client.post_multipart(
                "/v1/transcriptions",
                self.asr_headers(),
                {"audio": ("chunk.wav", b"audio", "audio/wav")},
                {},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(transcribe.call_args.args[-1], "b.gguf")


if __name__ == "__main__":
    unittest.main()
