"""Loopback-only HTTP service used by AppFlowy Web's local meeting mode."""

from __future__ import annotations

import base64
import hmac
import json
import os
from pathlib import Path

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from pydantic import BaseModel

from .runtime import (
    ASRFailure,
    ASRUnavailable,
    MAX_UPLOAD_BYTES,
    SUPPORTED_AUDIO_SUFFIXES,
    RuntimeConfig,
    available_models,
    is_ready,
    load_config,
    load_model_policy,
    save_model_policy,
    transcribe,
)


class ModelPolicyUpdate(BaseModel):
    enabled_models: list[str]
    default_model: str


def create_app(config: RuntimeConfig | None = None) -> FastAPI:
    runtime = config or load_config()
    app = FastAPI(title="AppFlowy Local Meeting ASR", docs_url=None, redoc_url=None)
    origins = tuple(
        origin.strip()
        for origin in os.environ.get(
            "APPFLOWY_ASR_CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        ).split(",")
        if origin.strip()
    )
    if not origins or "*" in origins:
        raise RuntimeError("APPFLOWY_ASR_CORS_ORIGINS must contain explicit browser origins")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )
    admin_user = os.environ.get("APPFLOWY_ASR_ADMIN_USER", "admin")
    admin_password = os.environ.get("APPFLOWY_ASR_ADMIN_PASSWORD", runtime.token)

    def authorize(authorization: str | None = Header(default=None)) -> None:
        expected = f"Bearer {runtime.token}"
        if not authorization or not hmac.compare_digest(authorization, expected):
            raise HTTPException(status_code=401, detail="Invalid local ASR token")

    def authorize_admin(authorization: str | None = Header(default=None)) -> None:
        try:
            scheme, encoded = (authorization or "").split(" ", 1)
            if scheme.lower() != "basic":
                raise ValueError("unsupported auth scheme")
            decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
            username, password = decoded.split(":", 1)
        except (ValueError, UnicodeDecodeError):
            raise HTTPException(
                status_code=401,
                detail="Admin sign-in required",
                headers={"WWW-Authenticate": "Basic realm=\"AppFlowy ASR Admin\""},
            ) from None
        if not hmac.compare_digest(username, admin_user) or not hmac.compare_digest(password, admin_password):
            raise HTTPException(
                status_code=401,
                detail="Invalid admin credentials",
                headers={"WWW-Authenticate": "Basic realm=\"AppFlowy ASR Admin\""},
            )

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/admin", response_class=HTMLResponse)
    def admin_console():
        page = Path(__file__).with_name("admin.html")
        translations_root = Path(__file__).resolve().parents[3] / "apps" / "web" / "src" / "@types" / "translations"
        try:
            markup = page.read_text(encoding="utf-8")
            translations = {
                language: json.loads((translations_root / f"{language}.json").read_text(encoding="utf-8"))["localAsrAdmin"]
                for language in ("fa", "en")
            }
            encoded_translations = json.dumps(translations, ensure_ascii=False).replace("</", "<\\/")
            return HTMLResponse(markup.replace("__ADMIN_TRANSLATIONS__", encoded_translations))
        except OSError:
            raise HTTPException(status_code=503, detail="Admin console assets are unavailable") from None
        except (KeyError, json.JSONDecodeError):
            raise HTTPException(status_code=503, detail="Admin console translations are unavailable") from None

    @app.get("/admin/api/models", dependencies=[Depends(authorize_admin)])
    def admin_models():
        available = available_models(runtime)
        policy = load_model_policy(runtime)
        enabled = set(policy["enabled_models"])
        return {
            "models": [
                {"id": model_id, "name": path.stem, "enabled": model_id in enabled}
                for model_id, path in available
            ],
            "enabled_models": policy["enabled_models"],
            "default_model": policy["default_model"],
        }

    @app.get("/admin/api/token", dependencies=[Depends(authorize_admin)])
    def admin_token():
        return {"token": runtime.token}

    @app.put("/admin/api/models", dependencies=[Depends(authorize_admin)])
    def update_admin_models(request: ModelPolicyUpdate):
        try:
            return save_model_policy(runtime, request.enabled_models, request.default_model)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None

    @app.get("/v1/capabilities", dependencies=[Depends(authorize)])
    def capabilities():
        policy = load_model_policy(runtime)
        models_by_id = dict(available_models(runtime))
        models = [(model_id, models_by_id[model_id]) for model_id in policy["enabled_models"] if model_id in models_by_id]
        ready = is_ready(runtime) and bool(models)
        default_model = policy["default_model"] if ready else ""
        default_path = models_by_id.get(default_model)
        return {
            "processing": {"asr": ready},
            "model": default_path.stem if default_path else None,
            "model_id": default_model if default_path else None,
            "models": [{"id": model_id, "name": path.stem} for model_id, path in models],
        }

    @app.post("/v1/transcriptions", dependencies=[Depends(authorize)])
    async def transcriptions(
        audio: UploadFile = File(...),
        language: str | None = Form(default=None, max_length=35),
        model: str | None = Form(default=None, max_length=1024),
    ):
        from pathlib import Path

        suffix = Path(audio.filename or '').suffix.lower()
        if suffix not in SUPPORTED_AUDIO_SUFFIXES:
            await audio.close()
            raise HTTPException(status_code=415, detail="Unsupported local audio format")
        payload = bytearray()
        try:
            while part := await audio.read(1024 * 1024):
                payload.extend(part)
                if len(payload) > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Audio chunk exceeds the local limit")
        finally:
            await audio.close()
        try:
            policy = load_model_policy(runtime)
            selected_model = model or policy["default_model"]
            if selected_model not in policy["enabled_models"]:
                raise HTTPException(status_code=422, detail="The selected local model is not enabled by the administrator")
            return transcribe(bytes(payload), language, runtime, suffix, selected_model)
        except HTTPException:
            raise
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except ASRUnavailable:
            raise HTTPException(status_code=503, detail="Local ASR model is unavailable") from None
        except ASRFailure:
            raise HTTPException(status_code=502, detail="Local ASR inference failed") from None

    return app


app = create_app()
