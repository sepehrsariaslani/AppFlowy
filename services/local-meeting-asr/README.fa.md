# رونویسی محلی جلسه در AppFlowy Web

این سرویس مستقل، مدل GGUF را با `transcribe-cli` روی همین رایانه اجرا می‌کند. به برنامهٔ Handy یا API بیرونی وابسته نیست. فایل مدل و برنامهٔ اجرا بیرون از Git باقی می‌مانند.

پیش‌نیازها: Python 3.11+، CMake، FFmpeg، `transcribe-cli` و یک یا چند مدل GGUF سازگار. مدل‌ها در Git قرار نمی‌گیرند.

```bash
cd services/local-meeting-asr
./setup-macos.sh
export APPFLOWY_ASR_API_TOKEN="$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))')"
export APPFLOWY_ASR_MODEL_DIR="/path/to/your/gguf-models"
export APPFLOWY_ASR_TRANSCRIBE_CLI_PATH="$PWD/.cache/transcribe.cpp/build/bin/transcribe-cli"
./run-local.sh
```

اگر فقط یک مدل دارید، به‌جای پوشه متغیر `APPFLOWY_ASR_MODEL_PATH="/path/to/model.gguf"` را تنظیم کنید. اگر چند مدل دارید، سرویس همهٔ فایل‌های `.gguf` در پوشه و زیرپوشه‌های آن را در تنظیمات Meetings نشان می‌دهد تا مدل هر جلسه را انتخاب کنید. فایل مدل از مسیر خارج از پوشه پذیرفته نمی‌شود. برای جداشدن از Handy، مدل‌های فعلی را در پوشه‌ای که خودتان نگه می‌دارید کپی کنید و `APPFLOWY_ASR_MODEL_DIR` را به آن بدهید؛ فایل مدل را به Git اضافه نکنید.

سرویس به `127.0.0.1:8766` گوش می‌دهد. در تنظیمات Meetings وب، همین نشانی و همان توکن را وارد کنید. اگر وب روی مبدأ دیگری اجرا می‌شود، مبدأ دقیق آن را با `APPFLOWY_ASR_CORS_ORIGINS` تعیین کنید؛ wildcard پذیرفته نیست.

مرورگر جلسه صدا را به WAV تک‌کانالهٔ PCM16/16kHz تبدیل می‌کند و قطعه‌های حداکثر ۲۰ ثانیه‌ای را فقط به این سرویس loopback می‌فرستد. دیکتهٔ کوتاه قالب‌های WAV، MP3، MP4، M4A، WebM، OGG و FLAC را می‌پذیرد؛ FFmpeg آن‌ها را پیش از اجرای مدل، روی همین دستگاه به WAV تبدیل می‌کند. سقف هر بارگذاری ۲۵ MiB و سقف مدت هر بارگذاری ۱۸۰ ثانیه است. متن رونوشت در سند بومی AppFlowy ذخیره می‌شود؛ خود این سرویس رونوشت را نگه نمی‌دارد. خلاصهٔ هوش مصنوعی همچنان از قابلیت AI پیکربندی‌شده برای فضای کاری استفاده می‌کند.

توکن در `sessionStorage` همان زبانه می‌ماند. برای سرویس روی میزبان شبکه‌ای، loopback را تغییر ندهید؛ این نسخه فقط برای سرویس محلی کاربر طراحی شده است.
