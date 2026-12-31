import { createRoot } from 'react-dom/client';

import type { AdminShellCopy, AdminNavItem } from './app/admin-shell/page';
import type { AdminModuleId } from './app/incident-console/page';
import type { LoginCopy, LoginProvider } from './app/login-card/page';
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

  void import('./app/login-card/page').then(({ LoginCard }) => {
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
  });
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

if (adminRoot) {
  navItems.push(
    { id: 'support', label: messages.consoleNavSupport, href: '#support' },
    { id: 'incidents', label: messages.consoleNavIncidents, href: '#incidents' },
    { id: 'analytics', label: messages.consoleNavAnalytics, href: '#analytics' },
    { id: 'communications', label: messages.consoleNavCommunications, href: '#communications' },
  );
}

if (adminRoot && panelElement) {
  const copy: AdminShellCopy = {
    brand: messages.loginBrand,
    management: messages.consoleManagement,
    dashboard: messages.consoleNavDashboard,
    dashboardAnalytics: {
      title: messages.adminDashboardAnalyticsTitle,
      description: messages.adminDashboardAnalyticsDescription,
      pageViews: messages.adminDashboardAnalyticsPageViews,
      impressions: messages.adminDashboardAnalyticsImpressions,
      clicks: messages.adminDashboardAnalyticsClicks,
      loading: messages.adminDashboardAnalyticsLoading,
      unavailable: messages.adminDashboardAnalyticsUnavailable,
      retry: messages.adminDashboardAnalyticsRetry,
      details: messages.adminDashboardAnalyticsDetails,
    },
    fieldRequired: messages.consoleFieldRequired,
    groupCore: messages.consoleGroupCore,
    groupPeople: messages.consoleGroupPeople,
    groupOperations: messages.consoleGroupOperations,
    groupAccess: messages.consoleGroupAccess,
    modules: {
      support: {
        title: messages.adminModuleSupportTitle,
        description: messages.adminModuleSupportDescription,
        status: messages.adminModuleSupportStatus,
        emptyTitle: messages.adminModuleSupportEmptyTitle,
        support: {
          unavailableDescription: messages.adminModuleUnavailableDescription,
          emptyDescription: messages.adminModuleSupportEmptyDescription,
          filterLabel: messages.adminModuleFilterLabel,
          allStatuses: messages.adminModuleAllStatuses,
          openStatus: messages.adminModuleOpenStatus,
          inProgressStatus: messages.adminModuleInProgressStatus,
          resolvedStatus: messages.adminModuleResolvedStatus,
          closedStatus: messages.adminModuleClosedStatus,
          detailsHeading: messages.adminModuleDetailsHeading,
          loading: messages.adminModuleSupportLoading,
          failed: messages.adminModuleSupportFailed,
          noTickets: messages.adminModuleSupportNoTickets,
          searchLabel: messages.adminModuleSupportSearchLabel,
          searchPlaceholder: messages.adminModuleSupportSearchPlaceholder,
          searchButton: messages.adminModuleSupportSearchButton,
          noSearchResults: messages.adminModuleSupportNoSearchResults,
          previousPage: messages.adminModuleSupportPreviousPage,
          nextPage: messages.adminModuleSupportNextPage,
          pageLabel: messages.adminModuleSupportPageLabel,
          pageOf: messages.adminModuleSupportPageOf,
          selectTicket: messages.adminModuleSupportSelectTicket,
          requesterLabel: messages.adminModuleSupportRequester,
          categoryLabel: messages.adminModuleSupportCategory,
          categoryBug: messages.adminModuleSupportCategoryBug,
          categoryQuestion: messages.adminModuleSupportCategoryQuestion,
          categoryBilling: messages.adminModuleSupportCategoryBilling,
          categoryOther: messages.adminModuleSupportCategoryOther,
          priorityLabel: messages.adminModuleSupportPriority,
          priorityLow: messages.adminModuleSupportPriorityLow,
          priorityNormal: messages.adminModuleSupportPriorityNormal,
          priorityHigh: messages.adminModuleSupportPriorityHigh,
          priorityUrgent: messages.adminModuleSupportPriorityUrgent,
          savePriority: messages.adminModuleSupportSavePriority,
          updated: messages.adminModuleSupportUpdatedNotice,
          assigneeLabel: messages.adminModuleSupportAssignee,
          unassigned: messages.adminModuleSupportUnassigned,
          assignToMe: messages.adminModuleSupportAssignToMe,
          historyLabel: messages.adminModuleSupportHistory,
          adminSender: messages.adminModuleSupportAdminSender,
          updatedLabel: messages.adminModuleSupportUpdated,
          replyLabel: messages.adminModuleSupportReply,
          replyPlaceholder: messages.adminModuleSupportReplyPlaceholder,
          sendReply: messages.adminModuleSupportSendReply,
          statusLabel: messages.adminModuleSupportStatusLabel,
          replyRequired: messages.adminModuleSupportReplyRequired,
        },
        cards: [
          {
            title: messages.adminModuleTicketsTitle,
            description: messages.adminModuleTicketsDescription,
            detail: messages.adminModuleTicketsDetail,
          },
        ],
      },
      incidents: {
        title: messages.adminModuleIncidentsTitle,
        description: messages.adminModuleIncidentsDescription,
        status: messages.adminModuleIncidentsStatus,
        emptyTitle: messages.adminIncidentEmptyTitle,
        incidents: {
          manualNotice: messages.adminIncidentManualNotice,
          allStatuses: messages.adminModuleAllStatuses,
          emptyTitle: messages.adminIncidentEmptyTitle,
          create: messages.adminIncidentCreate,
          createTitle: messages.adminIncidentCreateTitle,
          titleLabel: messages.adminIncidentTitleLabel,
          descriptionLabel: messages.adminIncidentDescriptionLabel,
          severityLabel: messages.adminIncidentSeverityLabel,
          severityMinor: messages.adminIncidentSeverityMinor,
          severityMajor: messages.adminIncidentSeverityMajor,
          severityCritical: messages.adminIncidentSeverityCritical,
          servicesLabel: messages.adminIncidentServicesLabel,
          services: {
            appflowy_web: messages.adminIncidentServiceWeb,
            appflowy_cloud: messages.adminIncidentServiceCloud,
            gotrue: messages.adminIncidentServiceAuth,
            appflowy_agent: messages.adminIncidentServiceAgent,
            hambaft_core: messages.adminIncidentServiceCore,
            minio: messages.adminIncidentServiceMinio,
            console: messages.adminIncidentServiceConsole,
            other: messages.adminIncidentServiceOther,
          },
          filterStatus: messages.adminIncidentFilterStatus,
          filterSeverity: messages.adminIncidentFilterSeverity,
          allSeverities: messages.adminIncidentAllSeverities,
          statusInvestigating: messages.adminIncidentStatusInvestigating,
          statusIdentified: messages.adminIncidentStatusIdentified,
          statusMonitoring: messages.adminIncidentStatusMonitoring,
          statusResolved: messages.adminIncidentStatusResolved,
          loading: messages.adminIncidentLoading,
          failed: messages.adminIncidentFailed,
          createFailed: messages.adminIncidentCreateFailed,
          created: messages.adminIncidentCreated,
          updated: messages.adminIncidentUpdated,
          updatedAt: messages.adminIncidentUpdatedAt,
          noItems: messages.adminIncidentNoItems,
          selectIncident: messages.adminIncidentSelect,
          details: messages.adminIncidentDetails,
          statusLabel: messages.adminIncidentStatusLabel,
          assignedTo: messages.adminIncidentAssignedTo,
          createdBy: messages.adminIncidentCreatedBy,
          affectedServices: messages.adminIncidentAffectedServices,
          assignToMe: messages.adminIncidentAssignToMe,
          saveSeverity: messages.adminIncidentSaveSeverity,
          updateMessageLabel: messages.adminIncidentUpdateMessageLabel,
          updateMessagePlaceholder: messages.adminIncidentUpdateMessagePlaceholder,
          addUpdate: messages.adminIncidentAddUpdate,
          timeline: messages.adminIncidentTimeline,
          timelineCreated: messages.adminIncidentTimelineCreated,
          timelineUpdate: messages.adminIncidentTimelineUpdate,
          timelineAssignment: messages.adminIncidentTimelineAssignment,
          createRequired: messages.adminIncidentCreateRequired,
          updateRequired: messages.adminIncidentUpdateRequired,
          cancel: messages.adminIncidentCancel,
        },
        cards: [{
          title: messages.adminModuleIncidentsTitle,
          description: messages.adminModuleIncidentsDescription,
          detail: messages.adminModuleIncidentsDetail,
        }],
      },
      analytics: {
        title: messages.adminModuleAnalyticsTitle,
        description: messages.adminModuleAnalyticsDescription,
        status: messages.adminModuleAnalyticsStatus,
        emptyTitle: messages.adminModuleAnalyticsEmptyTitle,
        analytics: {
          rangeLabel: messages.adminModuleAnalyticsRangeLabel,
          last7Days: messages.adminModuleAnalyticsLast7Days,
          last30Days: messages.adminModuleAnalyticsLast30Days,
          last90Days: messages.adminModuleAnalyticsLast90Days,
          groupLabel: messages.adminModuleAnalyticsGroupLabel,
          groupRoute: messages.adminModuleAnalyticsGroupRoute,
          groupPlacement: messages.adminModuleAnalyticsGroupPlacement,
          groupControl: messages.adminModuleAnalyticsGroupControl,
          groupEvent: messages.adminModuleAnalyticsGroupEvent,
          groupTarget: messages.adminModuleAnalyticsGroupTarget,
          groupRouteTarget: messages.adminModuleAnalyticsGroupRouteTarget,
          routeLabels: [
            { key: 'app-home', label: messages.adminModuleAnalyticsRouteAppHome },
            { key: 'workspace-home', label: messages.adminModuleAnalyticsRouteWorkspaceHome },
            { key: 'workspace-view', label: messages.adminModuleAnalyticsRouteWorkspaceView },
            { key: 'workspace-chat', label: messages.adminModuleAnalyticsRouteWorkspaceChat },
            { key: 'meetings', label: messages.adminModuleAnalyticsRouteMeetings },
            { key: 'calendar', label: messages.adminModuleAnalyticsRouteCalendar },
            { key: 'database-library', label: messages.adminModuleAnalyticsRouteDatabaseLibrary },
            { key: 'file-explorer', label: messages.adminModuleAnalyticsRouteFileExplorer },
            { key: 'agent-home', label: messages.adminModuleAnalyticsRouteAgentHome },
            { key: 'agent-chats', label: messages.adminModuleAnalyticsRouteAgentChats },
            { key: 'agent-directory', label: messages.adminModuleAnalyticsRouteAgentDirectory },
            { key: 'agent-skills', label: messages.adminModuleAnalyticsRouteAgentSkills },
            { key: 'agent-connections', label: messages.adminModuleAnalyticsRouteAgentConnections },
            { key: 'agent-triggers', label: messages.adminModuleAnalyticsRouteAgentTriggers },
            { key: 'agent-mail', label: messages.adminModuleAnalyticsRouteAgentMail },
            { key: 'trash', label: messages.adminModuleAnalyticsRouteTrash },
            { key: 'invite', label: messages.adminModuleAnalyticsRouteInvite },
            { key: 'auth', label: messages.adminModuleAnalyticsRouteAuth },
            { key: 'import', label: messages.adminModuleAnalyticsRouteImport },
            { key: 'published-page', label: messages.adminModuleAnalyticsRoutePublishedPage },
            { key: 'oauth', label: messages.adminModuleAnalyticsRouteOauth },
            { key: 'other', label: messages.adminModuleAnalyticsRouteOther },
          ],
          targetLabels: [
            { key: 'workspace-switcher', label: messages.adminModuleAnalyticsTargetWorkspaceSwitcher },
            { key: 'workspace-chat', label: messages.adminModuleAnalyticsTargetWorkspaceChat },
            { key: 'meetings', label: messages.adminModuleAnalyticsTargetMeetings },
            { key: 'calendar', label: messages.adminModuleAnalyticsTargetCalendar },
            { key: 'database-library', label: messages.adminModuleAnalyticsTargetDatabaseLibrary },
            { key: 'file-explorer', label: messages.adminModuleAnalyticsTargetFileExplorer },
            { key: 'create-page-sidebar', label: messages.adminModuleAnalyticsTargetCreatePageSidebar },
            { key: 'create-page-mobile', label: messages.adminModuleAnalyticsTargetCreatePageMobile },
            { key: 'search-sidebar', label: messages.adminModuleAnalyticsTargetSearchSidebar },
            { key: 'search-mobile', label: messages.adminModuleAnalyticsTargetSearchMobile },
            { key: 'mobile-menu', label: messages.adminModuleAnalyticsTargetMobileMenu },
            { key: 'mobile-ai-chat', label: messages.adminModuleAnalyticsTargetMobileAiChat },
            { key: 'mobile-notifications', label: messages.adminModuleAnalyticsTargetMobileNotifications },
            { key: 'desktop-notifications', label: messages.adminModuleAnalyticsTargetDesktopNotifications },
            { key: 'trash', label: messages.adminModuleAnalyticsTargetTrash },
            { key: 'agent-home', label: messages.adminModuleAnalyticsTargetAgentHome },
            { key: 'agent-chats', label: messages.adminModuleAnalyticsTargetAgentChats },
            { key: 'agent-directory', label: messages.adminModuleAnalyticsTargetAgentDirectory },
            { key: 'agent-mail', label: messages.adminModuleAnalyticsTargetAgentMail },
            { key: 'agent-create-chat', label: messages.adminModuleAnalyticsTargetAgentCreateChat },
            { key: 'agent-create-agent', label: messages.adminModuleAnalyticsTargetAgentCreateAgent },
            { key: 'agent-settings', label: messages.adminModuleAnalyticsTargetAgentSettings },
            { key: 'theme-toggle', label: messages.adminModuleAnalyticsTargetThemeToggle },
            { key: 'template-gallery', label: messages.adminModuleAnalyticsTargetTemplateGallery },
            { key: 'workspace-settings', label: messages.adminModuleAnalyticsTargetWorkspaceSettings },
          ],
          pendingValue: messages.adminModuleAnalyticsPendingValue,
          loading: messages.adminModuleAnalyticsLoading,
          failed: messages.adminModuleAnalyticsFailed,
          noRows: messages.adminModuleAnalyticsNoRows,
          breakdownTitle: messages.adminModuleAnalyticsBreakdownTitle,
          pageViewsLabel: messages.adminModuleAnalyticsPageViewsLabel,
          impressionsLabel: messages.adminModuleAnalyticsImpressionsLabel,
          clicksLabel: messages.adminModuleAnalyticsClicksLabel,
          privacyTitle: messages.adminModuleAnalyticsPrivacyTitle,
          privacyDescription: messages.adminModuleAnalyticsPrivacyDescription,
          eventsTitle: messages.adminModuleAnalyticsEventsTitle,
          events: [
            { name: 'page_view', description: messages.adminModuleAnalyticsPageViewEvent },
            { name: 'placement_impression', description: messages.adminModuleAnalyticsImpressionEvent },
            { name: 'placement_click', description: messages.adminModuleAnalyticsClickEvent },
          ],
        },
        cards: [
          {
            title: messages.adminModulePageViewsTitle,
            description: messages.adminModulePageViewsDescription,
            detail: messages.adminModulePageViewsDetail,
          },
          {
            title: messages.adminModuleClicksTitle,
            description: messages.adminModuleClicksDescription,
            detail: messages.adminModuleClicksDetail,
          },
        ],
      },
      communications: {
        title: messages.adminModuleCommunicationsTitle,
        description: messages.adminModuleCommunicationsDescription,
        status: messages.adminModuleCommunicationsStatus,
        emptyTitle: messages.adminModuleCommunicationsEmptyTitle,
        communications: {
          unavailableDescription: messages.adminModuleCommunicationsUnavailableDescription,
          channelLabel: messages.adminModuleCommunicationsChannelLabel,
          smsChannel: messages.adminModuleCommunicationsSmsChannel,
          emailChannel: messages.adminModuleCommunicationsEmailChannel,
          outboxChannel: messages.adminModuleCommunicationsOutboxChannel,
          addProvider: messages.adminModuleCommunicationsAddProvider,
          emailStatusAction: messages.adminModuleCommunicationsEmailStatusAction,
          detailsHeading: messages.adminModuleCommunicationsDetailsHeading,
        },
        cards: [
          {
            title: messages.adminModuleSmsTitle,
            description: messages.adminModuleSmsDescription,
            detail: messages.adminModuleSmsDetail,
          },
          {
            title: messages.adminModuleEmailTitle,
            description: messages.adminModuleEmailDescription,
            detail: messages.adminModuleEmailDetail,
          },
        ],
      },
    } satisfies Record<AdminModuleId, AdminShellCopy['modules'][AdminModuleId]>,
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
    failedStatus: messages.consoleNavFailedStatus,
    retry: messages.consoleNavRetry,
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
      unavailableTitle: messages.adminHealthUnavailableTitle,
      unavailableStatus: messages.adminHealthUnavailableStatus,
      hostMetricsTitle: messages.adminHealthHostMetricsTitle,
      hostMetricsDescription: messages.adminHealthHostMetricsDescription,
      auditTitle: messages.adminHealthAuditTitle,
      auditDescription: messages.adminHealthAuditDescription,
      servicesTitle: messages.adminHealthServicesTitle,
      servicesDescription: messages.adminHealthServicesDescription,
      backupsTitle: messages.adminHealthBackupsTitle,
      backupsDescription: messages.adminHealthBackupsDescription,
    },
    userDetail: {
      copyEmpty: messages.adminUserInviteCopyEmpty,
      copied: messages.adminUserInviteCopied,
      copyFallback: messages.adminUserInviteCopyFallback,
    },
    invite: {
      noRecords: messages.adminInviteNoRecords,
      global: {
        title: messages.adminGlobalInviteTitle,
        description: messages.adminGlobalInviteDescription,
        emailLabel: messages.adminGlobalInviteEmail,
        requiredText: messages.consoleFieldRequired,
        sendLink: messages.adminGlobalInviteSendLink,
        workspaceUnavailableTitle: messages.adminGlobalInviteWorkspaceUnavailableTitle,
        workspaceUnavailableDescription: messages.adminGlobalInviteWorkspaceUnavailableDescription,
      },
    },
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
      readOnlyHint: messages.adminTemplatesReadOnlyHint,
      categoriesTitle: messages.adminTemplateCategoriesTitle,
      categoriesDescription: messages.adminTemplateCategoriesDescription,
      addCategory: messages.adminTemplateCategoryAdd,
      categoryName: messages.adminTemplateCategoryName,
      categoryIcon: messages.adminTemplateCategoryIcon,
      categoryColor: messages.adminTemplateCategoryColor,
      categoryDescription: messages.adminTemplateCategoryDescription,
      categoryType: messages.adminTemplateCategoryType,
      categoryUseCase: messages.adminTemplateCategoryUseCase,
      categoryFeature: messages.adminTemplateCategoryFeature,
      categoryPriority: messages.adminTemplateCategoryPriority,
      editCategory: messages.adminTemplateCategoryEdit,
      deleteCategory: messages.adminTemplateCategoryDelete,
      saveCategory: messages.adminTemplateCategorySave,
      cancel: messages.adminTemplateCategoryCancel,
      confirmDeleteTitle: messages.adminTemplateCategoryConfirmDeleteTitle,
      confirmDeleteDescription: messages.adminTemplateCategoryConfirmDeleteDescription,
      confirmDelete: messages.adminTemplateCategoryConfirmDelete,
      categoriesLoading: messages.adminTemplateCategoriesLoading,
      categoriesFailed: messages.adminTemplateCategoriesFailed,
      categoriesEmpty: messages.adminTemplateCategoriesEmpty,
      retryCategories: messages.adminTemplateCategoriesRetry,
      categoryNameRequired: messages.adminTemplateCategoryNameRequired,
      categoryDetailsRequired: messages.adminTemplateCategoryDetailsRequired,
      iconProject: messages.adminTemplateCategoryIconProject,
      iconEngineering: messages.adminTemplateCategoryIconEngineering,
      iconStartups: messages.adminTemplateCategoryIconStartups,
      iconSchools: messages.adminTemplateCategoryIconSchools,
      iconMarketing: messages.adminTemplateCategoryIconMarketing,
      iconManagement: messages.adminTemplateCategoryIconManagement,
      iconHumanResources: messages.adminTemplateCategoryIconHumanResources,
      iconSales: messages.adminTemplateCategoryIconSales,
      iconTeamMeetings: messages.adminTemplateCategoryIconTeamMeetings,
      iconAi: messages.adminTemplateCategoryIconAi,
      iconDocs: messages.adminTemplateCategoryIconDocs,
      iconWiki: messages.adminTemplateCategoryIconWiki,
      iconDatabase: messages.adminTemplateCategoryIconDatabase,
      iconKanban: messages.adminTemplateCategoryIconKanban,
      categorySaveFailed: messages.adminTemplateCategorySaveFailed,
      categoryDeleteFailed: messages.adminTemplateCategoryDeleteFailed,
      categorySaved: messages.adminTemplateCategorySaved,
      categoryDeleted: messages.adminTemplateCategoryDeleted,
      categoryActions: messages.adminTemplateCategoryActions,
      editMetadata: messages.adminTemplateEditMetadata,
      templateAbout: messages.adminTemplateAbout,
      templateViewUrl: messages.adminTemplateViewUrl,
      templateCategories: messages.adminTemplateCategoriesLabel,
      templateCreator: messages.adminTemplateCreatorLabel,
      templateNew: messages.adminTemplateNewFlag,
      templateFeatured: messages.adminTemplateFeaturedFlag,
      templateRelated: messages.adminTemplateRelated,
      templateRelatedHelp: messages.adminTemplateRelatedHelp,
      templateLoading: messages.adminTemplateLoading,
      templateLoadFailed: messages.adminTemplateLoadFailed,
      saveTemplate: messages.adminTemplateSave,
      templateSaved: messages.adminTemplateSaved,
      templateSaveFailed: messages.adminTemplateSaveFailed,
      deleteTemplate: messages.adminTemplateDelete,
      templateDeleteTitle: messages.adminTemplateDeleteTitle,
      templateDeleteDescription: messages.adminTemplateDeleteDescription,
      templateDeleted: messages.adminTemplateDeleted,
      templateDeleteFailed: messages.adminTemplateDeleteFailed,
      creatorsTitle: messages.adminTemplateCreatorsTitle,
      creatorsDescription: messages.adminTemplateCreatorsDescription,
      addCreator: messages.adminTemplateCreatorAdd,
      creatorName: messages.adminTemplateCreatorName,
      creatorAvatar: messages.adminTemplateCreatorAvatar,
      creatorLinks: messages.adminTemplateCreatorLinks,
      creatorLinksHelp: messages.adminTemplateCreatorLinksHelp,
      editCreator: messages.adminTemplateCreatorEdit,
      saveCreator: messages.adminTemplateCreatorSave,
      creatorsLoading: messages.adminTemplateCreatorsLoading,
      creatorsFailed: messages.adminTemplateCreatorsFailed,
      creatorsEmpty: messages.adminTemplateCreatorsEmpty,
      creatorNameRequired: messages.adminTemplateCreatorNameRequired,
      creatorLinksInvalid: messages.adminTemplateCreatorLinksInvalid,
      creatorSaved: messages.adminTemplateCreatorSaved,
      creatorSaveFailed: messages.adminTemplateCreatorSaveFailed,
      creatorCount: messages.adminTemplateCreatorCount,
      creatorIdRequired: messages.adminTemplateCreatorRequired,
    },
    commerce: {
      search: messages.adminDirectorySearch,
      searchHint: messages.adminDirectorySearchHint,
      clearSearch: messages.adminDirectoryClearSearch,
      noResults: messages.adminDirectoryNoResults,
      missingFeesMetricLabel: messages.adminCommercePaidOrdersMissingFee,
      missingFeesWarning: messages.adminCommerceMissingFeesWarning,
      retry: messages.adminCommerceRetry,
      capabilitiesTitle: messages.adminCommerceCapabilitiesTitle,
      capabilitiesStatus: messages.adminCommerceCapabilitiesStatus,
      capabilities: [
        { title: messages.adminCommercePricingTitle, description: messages.adminCommercePricingDescription },
        { title: messages.adminCommerceInvoiceTitle, description: messages.adminCommerceInvoiceDescription },
        { title: messages.adminCommerceZibalTitle, description: messages.adminCommerceZibalDescription },
      ],
    },
  };
  const email = adminRoot.dataset.consoleProfileEmail ?? '';
  const profileUrl = adminRoot.dataset.consoleProfileGet ?? '';
  const logoutUrl = adminRoot.dataset.consoleLogoutPost ?? '';

  const assetBase = adminRoot.dataset.consoleAssetBase ?? '/assets';
  const dashboardUrl = adminRoot.dataset.consoleDashboardUrl ?? window.location.pathname;
  const analyticsUrl = adminRoot.dataset.consoleAnalyticsUrl ?? dashboardUrl.replace(/\/admin\/home\/?$/, '/admin/analytics');
  const supportUrl = adminRoot.dataset.consoleSupportUrl ?? dashboardUrl.replace(/\/admin\/home\/?$/, '/admin/support/tickets');
  const incidentsUrl = adminRoot.dataset.consoleIncidentsUrl ?? dashboardUrl.replace(/\/admin\/home\/?$/, '/admin/incidents');
  const panelHtml = panelElement.innerHTML;
  const userPanelUrl = adminRoot.dataset.consoleUserPanelUrl ?? '/web/home';
  void import('./app/admin-shell/page').then(({ AdminShell }) => {
    createRoot(adminRoot).render(
      <AdminShell
        assetBase={assetBase}
        copy={copy}
        dashboardUrl={dashboardUrl}
        analyticsUrl={analyticsUrl}
        supportUrl={supportUrl}
        incidentsUrl={incidentsUrl}
        logoutUrl={logoutUrl}
        navItems={navItems}
        panelHtml={panelHtml}
        profileUrl={profileUrl}
        userEmail={email}
        userPanelUrl={userPanelUrl}
      />,
    );
  }).catch(() => {
    document.documentElement.removeAttribute('data-console-ui-loading');
  });
}
