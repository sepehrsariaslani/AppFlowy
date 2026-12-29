import { createRoot } from 'react-dom/client';

import type { AdminShellCopy, AdminNavItem } from './app/admin-shell/page';
import { LoginCard, type LoginCopy, type LoginProvider } from './app/login-card/page';
import './styles.css';
import '@astryxdesign/theme-neutral/fonts.css';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';

declare const __ADMIN_CONSOLE_TRANSLATIONS__: {
  fa: Record<string, string>;
  'en-US': Record<string, string>;
};

const messages = document.documentElement.lang === 'en'
  ? __ADMIN_CONSOLE_TRANSLATIONS__['en-US']
  : __ADMIN_CONSOLE_TRANSLATIONS__.fa;

const loginRoot = document.querySelector<HTMLElement>('#console-login-root');
const loginConfig = loginRoot?.querySelector<HTMLElement>('[data-login-config]');

if (loginRoot && loginConfig) {
  const copy: LoginCopy = {
    brand: messages.loginBrand,
    title: messages.loginTitle,
    description: messages.loginDescription,
    email: messages.loginEmail,
    password: messages.loginPassword,
    required: messages.loginRequired,
    passwordOptional: messages.loginPasswordOptional,
    passwordHint: messages.loginPasswordHint,
    loading: messages.loginLoading,
    signIn: messages.loginSignIn,
    signUp: messages.loginSignUp,
    switchToSignUp: messages.loginSwitchToSignUp,
    switchToSignIn: messages.loginSwitchToSignIn,
    oauthHeading: messages.loginOAuthHeading,
    support: messages.loginSupport,
  };
  const providers: LoginProvider[] = [...loginConfig.querySelectorAll<HTMLAnchorElement>('[data-auth-provider]')]
    .map((anchor) => ({ href: anchor.href, name: anchor.textContent?.trim() ?? '' }))
    .filter((provider) => provider.name.length > 0);
  const redirectTo = loginConfig.querySelector<HTMLInputElement>('[data-login-redirect]')?.value;
  const assetBase = loginConfig.dataset.assetBase ?? '/assets';
  const signInUrl = loginConfig.dataset.signInUrl ?? '/web-api/signin';
  const signUpUrl = loginConfig.dataset.signUpUrl ?? '/web-api/signup';

  createRoot(loginRoot).render(
    <LoginCard
      assetBase={assetBase}
      copy={copy}
      providers={providers}
      redirectTo={redirectTo}
      signInUrl={signInUrl}
      signUpUrl={signUpUrl}
    />,
  );
}

const adminRoot = document.querySelector<HTMLElement>('#admin-console-root');
const panelElement = adminRoot?.querySelector<HTMLElement>('#sidebar-content');
const navItems: AdminNavItem[] = adminRoot
  ? [...adminRoot.querySelectorAll<HTMLButtonElement>('#console-legacy-nav button[data-console-nav]')]
      .map((button) => ({
        id: button.dataset.consoleNav ?? '',
        label: button.textContent?.trim() ?? '',
        href: button.getAttribute('hx-get') ?? '',
      }))
      .filter((item) => item.id && item.href)
  : [];

if (adminRoot && panelElement) {
  const copy: AdminShellCopy = {
    brand: messages.loginBrand,
    management: messages.consoleManagement,
    dashboard: messages.consoleNavDashboard,
    groupCore: messages.consoleGroupCore,
    groupPeople: messages.consoleGroupPeople,
    groupOperations: messages.consoleGroupOperations,
    groupAccess: messages.consoleGroupAccess,
    nav: {
      tools: messages.consoleNavTools,
      navigate: messages.consoleNavNavigate,
      'change-password': messages.consoleNavChangePassword,
      invite: messages.consoleNavInvite,
      'user-usage': messages.consoleNavUserUsage,
      'workspace-usage': messages.consoleNavWorkspaceUsage,
      commerce: messages.consoleNavCommerce,
      'sync-guide': messages.consoleNavSyncGuide,
      health: messages.consoleNavHealth,
      imports: messages.consoleNavImports,
      workspaces: messages.consoleNavWorkspaces,
      invitations: messages.consoleNavInvitations,
      guests: messages.consoleNavGuests,
      users: messages.consoleNavUsers,
      templates: messages.consoleNavTemplates,
      'create-user': messages.consoleNavCreateUser,
      sso: messages.consoleNavSso,
      'create-sso': messages.consoleNavCreateSso,
    },
    profile: messages.consoleNavProfile,
    userPanel: messages.userPanel,
    logout: messages.logout,
    navigationLabel: messages.consoleTopNavigation,
    skipToContent: messages.consoleSkipToContent,
    loading: messages.consoleNavLoading,
    failed: messages.consoleNavFailed,
    directory: {
      actions: messages.adminDirectoryActions,
      search: messages.adminDirectorySearch,
      searchHint: messages.adminDirectorySearchHint,
      clearSearch: messages.adminDirectoryClearSearch,
      noResults: messages.adminDirectoryNoResults,
    },
    health: {
      available: messages.adminHealthSummaryAvailable,
      needsAttention: messages.adminHealthSummaryAttention,
      checked: messages.adminHealthSummaryChecked,
    },
    userDetail: {
      copyEmpty: messages.adminUserInviteCopyEmpty,
      copied: messages.adminUserInviteCopied,
      copyFallback: messages.adminUserInviteCopyFallback,
    },
    invite: { noRecords: messages.adminInviteNoRecords },
    templates: {
      title: messages.adminTemplatesTitle,
      description: messages.adminTemplatesDescription,
      addHint: messages.adminTemplatesAddHint,
      openApp: messages.adminTemplatesOpenApp,
      name: messages.adminTemplatesName,
      descriptionColumn: messages.adminTemplatesDescriptionColumn,
      actions: messages.adminTemplatesActions,
      search: messages.adminTemplatesSearch,
      preview: messages.adminTemplatesPreview,
      edit: messages.adminTemplatesEdit,
      none: messages.adminTemplatesNone,
      noResults: messages.adminTemplatesNoResults,
      clearSearch: messages.adminTemplatesClearSearch,
      totalLabel: messages.adminTemplatesTotalLabel,
      describedLabel: messages.adminTemplatesDescribedLabel,
      needsDescriptionLabel: messages.adminTemplatesNeedsDescriptionLabel,
      describedGroup: messages.adminTemplatesDescribedGroup,
      needsDescriptionGroup: messages.adminTemplatesNeedsDescriptionGroup,
    },
  };
  const email = adminRoot.dataset.consoleProfileEmail ?? '';
  const profileUrl = adminRoot.dataset.consoleProfileGet ?? '';
  const logoutUrl = adminRoot.dataset.consoleLogoutPost ?? '';

  const assetBase = adminRoot.dataset.consoleAssetBase ?? '/assets';
  const dashboardUrl = adminRoot.dataset.consoleDashboardUrl ?? window.location.pathname;
  const panelHtml = panelElement.innerHTML;
  const userPanelUrl = adminRoot.dataset.consoleUserPanelUrl ?? '/web/home';
  void import('./app/admin-shell/page').then(({ AdminShell }) => {
    createRoot(adminRoot).render(
      <AdminShell
        assetBase={assetBase}
        copy={copy}
        dashboardUrl={dashboardUrl}
        logoutUrl={logoutUrl}
        navItems={navItems}
        panelHtml={panelHtml}
        profileUrl={profileUrl}
        userEmail={email}
        userPanelUrl={userPanelUrl}
      />,
    );
  });
}
