const messages = {
  en: {
    managedOptions:'Specify a valid binding and operation. Migration requires a saved plan file.',
    managedConfirm:'Review the operation and pass --confirm.',
    managedUncertain:'The operation could not be confirmed. Check database status and recover before retrying.',
    worker_rate_limited:'The workspace worker rate limit was reached.', retryAfter:'Try again after (seconds)',
    secretScope:'Use env list|set|delete|migrate --id ID [--project]. Set requires --name NAME --value-file PATH|-; delete requires --name NAME --confirm, and migrate requires --confirm.',
    worker_secret_migration_required:'Move this worker’s declared secrets with env migrate --id ID --confirm before editing.',
    webhookConfirm:'Use webhook create --id ID --confirm, status or verification --job ID, retry --job ID --delivery ID --confirm, or verify --job ID --enable|--disable --confirm. Disabling bypasses custom verification.',
    memberSharing:'Provide a valid grants JSON file and --confirm to change member access.',
    syncConfirm:'Specify the required binding, database or job and use --confirm for this operation.',
    syncInterval:'Use an interval from 60 to 31536000 seconds.',
    projectType:'The deployed worker type differs from this directory. Use a new directory.',
    projectCapability:'Choose an existing project capability with --capability NAME.',
    pendingProject:'A previous project publication is unresolved. Retry the original source before changing it.',
    bundleCollision:'A generated bundle name conflicts with an existing source file.',
    configuration:'Set HAMBAFT_WORKSPACE_ID, HAMBAFT_ACCESS_TOKEN and a valid HAMBAFT_URL.',
    example:'Unknown example.', previewTarget:'Set --target-type and --target-id for preview.',
    previewUpdated:'Preview updated', buildVerified:'Build verified', preview:'Preview',
    usage:'Usage: hambaft init|dev|deploy|list|run|logs|share|rollback|sync|webhook|env|databases [directory] [--bundle] [--json] [options]; hambaft api METHOD /api/<workspace-scoped-route> [--body JSON | --body-file PATH|-]; hambaft skills analytics [--from YYYY-MM-DD --to YYYY-MM-DD]',
    workerId:'Set --id or deploy this project first.', sharing:'Choose exactly one of --shared or --private.',
    worker_denied:'Access was denied. Check workspace and database permissions.',
    worker_runner_unavailable:'The worker runner is unavailable. Check its configuration.',
    worker_conflict:'The version changed. Reload the project before retrying.',
    worker_tool_input_invalid:'The input does not match the published tool schema.',
    worker_tool_output_invalid:'The tool result does not match the published output schema.',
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
    managedOptions:'اتصال و عملیات معتبر را مشخص کنید. مهاجرت به فایل پیش‌نمایش نیاز دارد.',
    managedConfirm:'عملیات را بررسی کنید و گزینهٔ --confirm را بفرستید.',
    managedUncertain:'نتیجهٔ عملیات تأیید نشد. پیش از تلاش دوباره وضعیت پایگاه را بررسی و در صورت نیاز بازیابی کنید.',
    worker_rate_limited:'به سقف نرخ ورکرهای فضای کاری رسیدید.', retryAfter:'زمان تلاش مجدد (ثانیه)',
    secretScope:'از env list|set|delete|migrate با --id ID و در صورت نیاز --project استفاده کنید. برای set گزینه‌های --name NAME و --value-file PATH|-، برای delete نام و --confirm و برای migrate گزینهٔ --confirm لازم است.',
    worker_secret_migration_required:'پیش از ویرایش، رازهای تعریف‌شده را با env migrate --id ID --confirm منتقل کنید.',
    webhookConfirm:'برای ساخت از webhook create --id ID --confirm، برای وضعیت از status یا verification با --job ID و برای تلاش دوباره از retry با --job و --delivery و --confirm استفاده کنید. تغییر بررسی به verify با --job و یکی از --enable یا --disable و --confirm نیاز دارد. غیرفعال کردن، بررسی سفارشی را دور می‌زند.',
    syncConfirm:'اتصال، پایگاه یا کار لازم را مشخص کنید و برای این عملیات --confirm بفرستید.',
    syncInterval:'فاصله را بین ۶۰ و ۳۱۵۳۶۰۰۰ ثانیه وارد کنید.',
    projectType:'نوع ورکر منتشرشده با این پوشه تفاوت دارد. از پوشهٔ تازه استفاده کنید.',
    projectCapability:'قابلیت موجود پروژه را با --capability NAME انتخاب کنید.',
    pendingProject:'نتیجهٔ انتشار قبلی مشخص نیست. پیش از تغییر کد، انتشار نسخهٔ قبلی را دوباره امتحان کنید.',
    bundleCollision:'نام فایل ساخته‌شده با یکی از فایل‌های منبع تداخل دارد.',
    configuration:'متغیرهای HAMBAFT_WORKSPACE_ID و HAMBAFT_ACCESS_TOKEN و نشانی معتبر HAMBAFT_URL را تنظیم کنید.',
    example:'نمونه شناخته نشد.', previewTarget:'برای پیش‌نمایش، --target-type و --target-id را مشخص کنید.',
    previewUpdated:'پیش‌نمایش به‌روز شد', buildVerified:'ساخت بررسی شد', preview:'پیش‌نمایش',
    usage:'روش استفاده: hambaft init|dev|deploy|list|run|logs|share|rollback|sync|webhook|env|databases [directory] [--bundle] [--json] [options]؛ hambaft api METHOD /api/<مسیر-فضای-کاری> [--body JSON | --body-file PATH|-]؛ hambaft skills analytics [--from YYYY-MM-DD --to YYYY-MM-DD]',
    workerId:'گزینهٔ --id را مشخص کنید یا ابتدا پروژه را منتشر کنید.',
    memberSharing:'برای تغییر دسترسی اعضا، فایل JSON معتبر و گزینهٔ --confirm را وارد کنید.',
    sharing:'فقط یکی از گزینه‌های --shared و --private را انتخاب کنید.',
    worker_denied:'دسترسی رد شد. مجوزهای فضای کاری و پایگاه را بررسی کنید.',
    worker_runner_unavailable:'اجرای ایزوله در دسترس نیست. پیکربندی آن را بررسی کنید.',
    worker_conflict:'نسخه تغییر کرده است. پیش از تلاش دوباره پروژه را بازخوانی کنید.',
    worker_tool_input_invalid:'ورودی با شِمای منتشرشدهٔ ابزار مطابقت ندارد.',
    worker_tool_output_invalid:'نتیجهٔ ابزار با شِمای خروجی منتشرشده مطابقت ندارد.',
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
export function formatCliError(error, locale=process.env.HAMBAFT_LOCALE ?? process.env.LC_ALL ?? process.env.LANG ?? 'en') {
  const key=error?.cliKey ?? (error?.code === 'EEXIST' ? 'EEXIST' : error?.message) ?? 'unavailable';
  const text=cliText(key,locale), seconds=error?.retryAfterSeconds;
  return key==='worker_rate_limited' && Number.isSafeInteger(seconds) && seconds>0 && seconds<=86401
    ? text+' · '+cliText('retryAfter',locale)+' '+new Intl.NumberFormat(locale.toLowerCase().startsWith('fa') ? 'fa' : 'en').format(seconds)
    : text;
}
