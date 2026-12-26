# بررسی بلوک و نمای سفارشی Notion

تاریخ بررسی ۲۱ دسامبر ۲۰۲۶ است. قابلیت Notion در مرحلهٔ آزمایشی معرفی شده و جزئیات آن می‌تواند تغییر کند.

## رفتار و طراحی

[راهنمای کاربر](https://www.notion.com/help/custom-blocks) و [مفاهیم توسعه](https://developers.notion.com/custom-blocks/guides/concepts) میان تعریف قابل انتشار و نمونهٔ قرارگرفته در صفحه تفاوت می‌گذارند. یک تعریف می‌تواند در چند جای فضای کاری استفاده شود و هر نمونه اتصال‌های دادهٔ خودش را دارد. شکل‌های نمایش شامل بلوک درون صفحه، نمای پایگاه، صفحهٔ کامل و بخش چیدمان صفحهٔ ردیف هستند.

[راهنمای اتصال داده](https://developers.notion.com/custom-blocks/guides/bind-query-data) کلیدهای معنایی صفحه و منبع داده را در تعریف اعلام می‌کند. هنگام نصب، منبع و ستون‌های متناظر انتخاب می‌شوند. [پرس‌وجو](https://developers.notion.com/custom-blocks/reference/data-source-queries) از فیلتر، مرتب‌سازی و اشتراک تغییرات پشتیبانی می‌کند. [صفحه‌ها](https://developers.notion.com/custom-blocks/reference/pages)، [ناوبری](https://developers.notion.com/custom-blocks/reference/navigation) و [شناسهٔ بیننده](https://developers.notion.com/custom-blocks/reference/users) APIهای جدا دارند.

[امنیت](https://developers.notion.com/custom-blocks/guides/security) اجرای رابط را در قاب محدود مرورگر توضیح می‌دهد. دسترسی به داده به مجوز بیننده و دسترسی اعلام‌شدهٔ تعریف وابسته است. [اشتراک](https://developers.notion.com/custom-blocks/guides/sharing) دسترسی به نمونه، مدیریت ورکر و کد منبع را جدا می‌کند. [ظاهر](https://developers.notion.com/custom-blocks/guides/appearance) بر توکن‌های رنگ، اندازهٔ انعطاف‌پذیر و هماهنگی با پوسته تکیه دارد. [تنظیمات](https://developers.notion.com/custom-blocks/reference/preferences) و [قلاب‌های React](https://developers.notion.com/custom-blocks/reference/react) تغییر پوسته و داده را به رابط منتقل می‌کنند.

[راه‌اندازی](https://developers.notion.com/custom-blocks/quickstart)، [پیش‌نمایش و انتشار](https://developers.notion.com/custom-blocks/guides/preview-deploy) و [آماده‌سازی قاب](https://developers.notion.com/custom-blocks/reference/initialization) مسیر ویرایش محلی، بررسی در میزبان و انتشار را نشان می‌دهند. [مرجع SDK](https://developers.notion.com/custom-blocks/reference.md) فهرست APIها و [مدیریت خطا](https://developers.notion.com/custom-blocks/reference/errors) رفتار درخواست ناموفق را شرح می‌دهد.

## نمونه‌های منتشرشده

[گزارش مارکو](https://note.com/marco_174cm/n/n429567963170?hl=en) سه رابط برای نمایش پوستر، مرور دفترمانند و نقشه ساخته است. [مجموعهٔ عمومی بلوک‌ها](https://github.com/mf-consulting-opensource/notion-custom-blocks) نمونه‌های برنامهٔ کار، هدف، صورت‌حساب و زمان‌بندی را معرفی می‌کند. این نمونه‌ها در انتخاب سناریوها الهام‌بخش بودند و کد و تصاویرشان کپی نشده‌اند.

## رفتار هامبافت

[راهنمای ورکر هامبافت](../services/workers/README.fa.md) قرارداد مستقل، اتصال به Cloud و محدودیت‌های آن را توضیح می‌دهد. رابط در قاب بدون دسترسی مستقیم شبکه اجرا می‌شود. مجوز هر درخواست از Cloud بررسی می‌شود و هر بیننده دسترسی مؤلفه را جدا تأیید می‌کند. منابع، شناسه‌ها و ساختار ذخیره‌سازی AppFlowy هستند.

در هامبافت اشتراک داده با بازخوانی دوره‌ای ۱۵ ثانیه‌ای انجام می‌شود. API صفحه از عنوان، متن بلاک و ویرایش کنترل‌شدهٔ متن پشتیبانی می‌کند. فهرست عمومی اعضا، تغییر قالب‌بندی دلخواه بلاک، بازکردن نشانی خارجی و API سازگار با SDK خود Notion در این مرحله پیاده نشده‌اند. برای داده‌های غیرعمومی، پذیرش با حساب‌های جدا و Cloud واقعی لازم است.

ارتفاع هر بلوک سفارشی در وب از محتوای iframe پیروی می‌کند یا با اشاره‌گر/صفحه‌کلید روی همان نمونه ذخیره می‌شود. MCP می‌تواند مقدار را با `get_worker_component_location` بخواند و پس از بررسی مجوز و revision با `set_custom_block_size` تغییر دهد یا به اندازهٔ محتوا برگرداند. این تغییر، API صفحه یا SDK را با Notion سازگار نمی‌کند.
