"""Loopback-only HTTP service used by AppFlowy Web's local meeting mode."""

from __future__ import annotations

import hmac
import os

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .runtime import (
    ASRFailure,
    ASRUnavailable,
    MAX_UPLOAD_BYTES,
    SUPPORTED_AUDIO_SUFFIXES,
    RuntimeConfig,
    available_models,
    is_ready,
    load_config,
    transcribe,
)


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

    def authorize(authorization: str | None = Header(default=None)) -> None:
        expected = f"Bearer {runtime.token}"
        if not authorization or not hmac.compare_digest(authorization, expected):
            raise HTTPException(status_code=401, detail="Invalid local ASR token")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.get("/v1/capabilities", dependencies=[Depends(authorize)])
    def capabilities():
        ready = is_ready(runtime)
        models = available_models(runtime) if ready else []
        return {
            "processing": {"asr": ready},
            "model": models[0][1].name if models else None,
            "model_id": models[0][0] if models else None,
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
            return transcribe(bytes(payload), language, runtime, suffix, model)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except ASRUnavailable:
            raise HTTPException(status_code=503, detail="Local ASR model is unavailable") from None
        except ASRFailure:
            raise HTTPException(status_code=502, detail="Local ASR inference failed") from None

    return app


app = create_app()
