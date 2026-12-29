import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const directory = path.dirname(fileURLToPath(import.meta.url));
const pathPrefix = process.env.ADMIN_FRONTEND_PATH_PREFIX ?? '/console';
const translationDirectory = process.env.CONSOLE_TRANSLATION_DIR
  ?? path.resolve(directory, '../../../../frontend/resources/translations');
const consoleTranslationKeys = [
  'loginBrand',
  'loginTitle',
  'loginDescription',
  'loginEmail',
  'loginPassword',
  'loginRequired',
  'loginPasswordOptional',
  'loginPasswordHint',
  'loginLoading',
  'loginSignIn',
  'loginSignUp',
  'loginSwitchToSignUp',
  'loginSwitchToSignIn',
  'loginOAuthHeading',
  'loginSupport',
  'consoleManagement',
  'consoleOverview',
  'consoleGroupCore',
  'consoleGroupPeople',
  'consoleGroupOperations',
  'consoleGroupAccess',
  'consoleNavDashboard',
  'consoleNavTools',
  'consoleNavNavigate',
  'consoleNavChangePassword',
  'consoleNavInvite',
  'consoleNavUserUsage',
  'consoleNavWorkspaceUsage',
  'consoleNavCommerce',
  'consoleNavSupport',
  'consoleNavAnalytics',
  'consoleNavCommunications',
  'consoleNavSyncGuide',
  'consoleNavHealth',
  'consoleNavImports',
  'consoleNavWorkspaces',
  'consoleNavInvitations',
  'consoleNavGuests',
  'consoleNavUsers',
  'consoleNavTemplates',
  'consoleNavCreateUser',
  'consoleNavSso',
  'consoleNavCreateSso',
  'consoleNavProfile',
  'consoleNavLoading',
  'consoleNavFailed',
  'consoleTopNavigation',
  'consoleSkipToContent',
  'userPanel',
  'logout',
  'adminDirectoryActions',
  'adminDirectorySearch',
  'adminDirectorySearchHint',
  'adminDirectoryClearSearch',
  'adminDirectoryNoResults',
  'adminHealthSummaryAvailable',
  'adminHealthSummaryAttention',
  'adminHealthSummaryChecked',
  'adminHealthUnavailableTitle',
  'adminHealthUnavailableStatus',
  'adminHealthHostMetricsTitle',
  'adminHealthHostMetricsDescription',
  'adminHealthAuditTitle',
  'adminHealthAuditDescription',
  'adminHealthServicesTitle',
  'adminHealthServicesDescription',
  'adminHealthBackupsTitle',
  'adminHealthBackupsDescription',
  'adminUserInviteCopyEmpty',
  'adminUserInviteCopied',
  'adminUserInviteCopyFallback',
  'adminInviteNoRecords',
  'adminModuleSupportTitle',
  'adminModuleSupportDescription',
  'adminModuleSupportStatus',
  'adminModuleSupportEmptyTitle',
  'adminModuleUnavailableDescription',
  'adminModuleFilterLabel',
  'adminModuleAllStatuses',
  'adminModuleActiveStatus',
  'adminModuleResolvedStatus',
  'adminModuleCreateIncident',
  'adminModuleDetailsHeading',
  'adminModuleTicketsTitle',
  'adminModuleTicketsDescription',
  'adminModuleTicketsDetail',
  'adminModuleIncidentsTitle',
  'adminModuleIncidentsDescription',
  'adminModuleIncidentsDetail',
  'adminModuleAnalyticsTitle',
  'adminModuleAnalyticsDescription',
  'adminModuleAnalyticsStatus',
  'adminModuleAnalyticsEmptyTitle',
  'adminModuleAnalyticsRangeLabel',
  'adminModuleAnalyticsLast7Days',
  'adminModuleAnalyticsLast30Days',
  'adminModuleAnalyticsLast90Days',
  'adminModuleAnalyticsPendingValue',
  'adminModuleAnalyticsPrivacyTitle',
  'adminModuleAnalyticsPrivacyDescription',
  'adminModuleAnalyticsEventsTitle',
  'adminModuleAnalyticsPageViewEvent',
  'adminModuleAnalyticsImpressionEvent',
  'adminModuleAnalyticsClickEvent',
  'adminModulePageViewsTitle',
  'adminModulePageViewsDescription',
  'adminModulePageViewsDetail',
  'adminModuleClicksTitle',
  'adminModuleClicksDescription',
  'adminModuleClicksDetail',
  'adminModuleCommunicationsTitle',
  'adminModuleCommunicationsDescription',
  'adminModuleCommunicationsStatus',
  'adminModuleCommunicationsEmptyTitle',
  'adminModuleSmsTitle',
  'adminModuleSmsDescription',
  'adminModuleSmsDetail',
  'adminModuleEmailTitle',
  'adminModuleEmailDescription',
  'adminModuleEmailDetail',
  'adminCommerceCapabilitiesTitle',
  'adminCommerceCapabilitiesStatus',
  'adminCommercePricingTitle',
  'adminCommercePricingDescription',
  'adminCommerceInvoiceTitle',
  'adminCommerceInvoiceDescription',
  'adminCommerceZibalTitle',
  'adminCommerceZibalDescription',
  'adminTemplatesTitle',
  'adminTemplatesDescription',
  'adminTemplatesAddHint',
  'adminTemplatesOpenApp',
  'adminTemplatesName',
  'adminTemplatesDescriptionColumn',
  'adminTemplatesActions',
  'adminTemplatesSearch',
  'adminTemplatesPreview',
  'adminTemplatesEdit',
  'adminTemplatesNone',
  'adminTemplatesNoResults',
  'adminTemplatesClearSearch',
  'adminTemplatesTotalLabel',
  'adminTemplatesDescribedLabel',
  'adminTemplatesNeedsDescriptionLabel',
  'adminTemplatesDescribedGroup',
  'adminTemplatesNeedsDescriptionGroup',
] as const;

function readConsoleTranslations(filename: string): Record<(typeof consoleTranslationKeys)[number], string> {
  const parsed = JSON.parse(readFileSync(path.join(translationDirectory, filename), 'utf8')) as {
    webConsole?: Record<string, unknown>;
  };
  const section = parsed.webConsole;
  if (!section) throw new Error(`${filename} is missing the webConsole section`);

  return Object.fromEntries(consoleTranslationKeys.map((key) => {
    const value = section[key];
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`${filename} is missing webConsole.${key}`);
    }
    return [key, value];
  })) as Record<(typeof consoleTranslationKeys)[number], string>;
}

const consoleTranslations = {
  fa: readConsoleTranslations('fa.json'),
  'en-US': readConsoleTranslations('en-US.json'),
};

export default defineConfig({
  base: `${pathPrefix}/assets/console-ui/`,
  define: { __ADMIN_CONSOLE_TRANSLATIONS__: JSON.stringify(consoleTranslations) },
  plugins: [react()],
  build: {
    outDir: path.resolve(directory, 'dist'),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/console-app.js',
        chunkFileNames: 'assets/console-[name].js',
        assetFileNames: (asset) => asset.name?.endsWith('.css')
          ? 'assets/console-app.css'
          : 'assets/[name][extname]',
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 4175,
    strictPort: true,
  },
});
