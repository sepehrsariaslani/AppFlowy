const messages = {
  en: {
    projectType:'The deployed worker type differs from this directory. Use a new directory.',
    projectCapability:'Choose an existing project capability with --capability NAME.',
    pendingProject:'A previous project publication is unresolved. Retry the original source before changing it.',
    bundleCollision:'A generated bundle name conflicts with an existing source file.',
    configuration:'Set HAMBAFT_WORKSPACE_ID, HAMBAFT_ACCESS_TOKEN and a valid HAMBAFT_URL.',
    example:'Unknown example.', previewTarget:'Set --target-type and --target-id for preview.',
    previewUpdated:'Preview updated', buildVerified:'Build verified', preview:'Preview',
    usage:'Usage: hambaft init|dev|deploy|list|run|logs|share|rollback [directory] [--bundle] [--json] [options]; hambaft api METHOD /api/<workspace-scoped-route> [--body JSON | --body-file PATH|-]; hambaft skills analytics [--from YYYY-MM-DD --to YYYY-MM-DD]',
    workerId:'Set --id or deploy this project first.', sharing:'Choose exactly one of --shared or --private.',
    worker_denied:'Access was denied. Check workspace and database permissions.',
    worker_runner_unavailable:'The worker runner is unavailable. Check its configuration.',
    worker_conflict:'The version changed. Reload the project before retrying.',
    access_denied:'Workspace owner access is required for this report.',
    invalid_date_range:'Use valid dates within a 366-day range.',
    apiMethod:'Use GET, POST, PUT, PATCH or DELETE.',
    apiPath:'Use an API path inside the configured workspace.',
    apiBody:'The --body value must be valid JSON.',
    apiBodySource:'Use one valid JSON body source: --body or --body-file PATH|- .',
    worker_missing:'The worker was not found or is not accessible.',
    invalid_worker:'The worker package or input is invalid.',
    EEXIST:'The project already exists. Choose another directory.',
    unavailable:'The worker operation failed. Check the connection, permissions and project settings.',
  },
  fa: {
    projectType:'نوع ورکر منتشرشده با این پوشه تفاوت دارد. از پوشهٔ تازه استفاده کنید.',
    projectCapability:'قابلیت موجود پروژه را با --capability NAME انتخاب کنید.',
    pendingProject:'نتیجهٔ انتشار قبلی مشخص نیست. پیش از تغییر کد، انتشار نسخهٔ قبلی را دوباره امتحان کنید.',
    bundleCollision:'نام فایل ساخته‌شده با یکی از فایل‌های منبع تداخل دارد.',
    configuration:'متغیرهای HAMBAFT_WORKSPACE_ID و HAMBAFT_ACCESS_TOKEN و نشانی معتبر HAMBAFT_URL را تنظیم کنید.',
    example:'نمونه شناخته نشد.', previewTarget:'برای پیش‌نمایش، --target-type و --target-id را مشخص کنید.',
    previewUpdated:'پیش‌نمایش به‌روز شد', buildVerified:'ساخت بررسی شد', preview:'پیش‌نمایش',
    usage:'روش استفاده: hambaft init|dev|deploy|list|run|logs|share|rollback [directory] [--bundle] [--json] [options]؛ hambaft api METHOD /api/<مسیر-فضای-کاری> [--body JSON | --body-file PATH|-]؛ hambaft skills analytics [--from YYYY-MM-DD --to YYYY-MM-DD]',
    workerId:'گزینهٔ --id را مشخص کنید یا ابتدا پروژه را منتشر کنید.',
    sharing:'فقط یکی از گزینه‌های --shared و --private را انتخاب کنید.',
    worker_denied:'دسترسی رد شد. مجوزهای فضای کاری و پایگاه را بررسی کنید.',
    worker_runner_unavailable:'اجرای ایزوله در دسترس نیست. پیکربندی آن را بررسی کنید.',
    worker_conflict:'نسخه تغییر کرده است. پیش از تلاش دوباره پروژه را بازخوانی کنید.',
    access_denied:'برای این گزارش به دسترسی مالک فضای کاری نیاز دارید.',
    invalid_date_range:'تاریخ‌های معتبر را در بازه‌ای حداکثر ۳۶۶روزه وارد کنید.',
    apiMethod:'از یکی از روش‌های GET، POST، PUT، PATCH یا DELETE استفاده کنید.',
    apiPath:'مسیر API باید در فضای کاری تنظیم‌شده باشد.',
    apiBody:'مقدار --body باید JSON معتبر باشد.',
    apiBodySource:'فقط یک منبع JSON معتبر انتخاب کنید: --body یا --body-file PATH|- .',
    worker_missing:'ورکر پیدا نشد یا قابل دسترسی نیست.',
    invalid_worker:'بسته یا ورودی ورکر معتبر نیست.',
    EEXIST:'پروژه از قبل وجود دارد. پوشهٔ دیگری انتخاب کنید.',
    unavailable:'عملیات ورکر انجام نشد. اتصال، مجوزها و تنظیمات پروژه را بررسی کنید.',
  },
};

export function cliText(key, locale=process.env.HAMBAFT_LOCALE ?? process.env.LC_ALL ?? process.env.LANG ?? 'en') {
  const language=locale.toLowerCase().startsWith('fa') ? 'fa' : 'en';
  return Object.hasOwn(messages[language],key) ? messages[language][key] : messages[language].unavailable;
}
export const cliError = key => Object.assign(new Error(key),{ cliKey:key });
export const formatCliError = error => cliText(error?.cliKey ?? (error?.code === 'EEXIST' ? 'EEXIST' : error?.message) ?? 'unavailable');
