import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  Activity,
  ChartNoAxesCombined,
  Compass,
  ExternalLink,
  FileUp,
  GalleryVerticalEnd,
  Gauge,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MailOpen,
  MailPlus,
  MessagesSquare,
  PanelsTopLeft,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  ShieldPlus,
  Siren,
  UserRound,
  UserRoundPlus,
  UsersRound,
  Wrench,
} from 'lucide-react';

import { AppShell } from '@astryxdesign/core/AppShell';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Heading, Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/Stack';
import { Theme } from '@astryxdesign/core/theme';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { TopNav } from '@astryxdesign/core/TopNav';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

import { AdminDashboard, type AdminDashboardAnalyticsCopy, type AdminMetric, type AdminService } from '../admin-dashboard/page';
import { readAdminDirectory, type AdminDirectoryCopy } from '../admin-directory/model';
import { readAdminCommerce, type AdminCommerceCopy } from '../admin-commerce/model';
import { AdminHealth, readAdminHealth, type AdminHealthCopy } from '../admin-health/page';
import { readAdminInvite, type AdminInviteCopy } from '../admin-invite/model';
import { AdminSsoDetail, readAdminSsoDetail } from '../admin-sso-detail/page';
import { AdminServerForm, readAdminServerForm } from '../admin-server-form/page';
import { AdminUserDetail, readAdminUserDetail, type AdminUserDetailCopy } from '../admin-user-detail/page';
import type { AdminTemplateRow, AdminTemplatesCopy } from '../admin-templates/page';
import type { AdminModuleId, AdminModulePageCopy } from '../incident-console/page';

const AdminTemplates = lazy(() => import('../admin-templates/page').then(({ AdminTemplates: Page }) => ({ default: Page })));
const AdminModuleStatus = lazy(() => import('../incident-console/page').then(({ AdminModuleStatus: Page }) => ({ default: Page })));
const AdminDirectoryPage = lazy(() => import('../admin-directory/page').then(({ AdminDirectory: Page }) => ({ default: Page })));
const AdminCommercePage = lazy(() => import('../admin-commerce/page').then(({ AdminCommerce: Page }) => ({ default: Page })));
const AdminInvitePage = lazy(() => import('../admin-invite/page').then(({ AdminInvite: Page }) => ({ default: Page })));
const AdminGlobalInvitePage = lazy(() => import('../admin-invite/page').then(({ AdminGlobalInvite: Page }) => ({ default: Page })));

class AdminLazyModuleErrorBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export type AdminNavItem = { id: string; label: string; href: string };

export type AdminShellCopy = {
  brand: string;
  management: string;
  dashboard: string;
  dashboardAnalytics: AdminDashboardAnalyticsCopy;
  fieldRequired: string;
  groupCore: string;
  groupPeople: string;
  groupOperations: string;
  groupAccess: string;
  modules: Record<AdminModuleId, AdminModulePageCopy>;
  nav: Record<string, string>;
  profile: string;
  userPanel: string;
  logout: string;
  navigationLabel: string;
  skipToContent: string;
  loading: string;
  failed: string;
  failedStatus: string;
  retry: string;
  directory: AdminDirectoryCopy;
  health: AdminHealthCopy;
  userDetail: AdminUserDetailCopy;
  invite: AdminInviteCopy;
  templates: AdminTemplatesCopy;
  commerce: AdminCommerceCopy;
};

function AdminUnavailablePanel({
  description,
  message,
  onRetry,
  retryLabel,
  section,
  title,
}: {
  description: string;
  message: string;
  onRetry: () => void;
  retryLabel: string;
  section: string;
  title: string;
}) {
  const headingId = `admin-${section}-unavailable-heading`;
  return (
    <section aria-labelledby={headingId} className="console-directory-page" data-console-section={section}>
      <Card padding={4}>
        <VStack gap={3}>
          <Heading accessibilityLevel={1} id={headingId} level={2}>{title}</Heading>
          {description && <Text color="secondary" type="body">{description}</Text>}
          <Text role="status" type="body">{message}</Text>
          <div>
            <Button icon={<RefreshCw aria-hidden="true" size={16} />} label={retryLabel} onClick={onRetry} size="sm" variant="secondary" />
          </div>
        </VStack>
      </Card>
    </section>
  );
}

function AdminModuleLoading({ loading, section, title }: { loading: string; section: string; title: string }) {
  const headingId = `admin-module-${section}-loading-heading`;
  return (
    <section aria-busy="true" aria-labelledby={headingId} className="console-dashboard" data-console-section={section}>
      <Card padding={4}>
        <VStack gap={3}>
          <Heading accessibilityLevel={1} id={headingId} level={2}>{title}</Heading>
          <Text color="secondary" role="status" type="body">{loading}</Text>
        </VStack>
      </Card>
    </section>
  );
}

type AdminShellProps = {
  assetBase: string;
  copy: AdminShellCopy;
  dashboardUrl: string;
  analyticsUrl: string;
  supportUrl: string;
  incidentsUrl: string;
  logoutUrl: string;
  navItems: AdminNavItem[];
  panelHtml: string;
  profileUrl: string;
  userEmail: string;
  userPanelUrl: string;
};

const groups = [
  { title: 'groupCore', ids: ['tools', 'navigate'] },
  { title: 'groupPeople', ids: ['users', 'workspaces', 'invitations', 'guests', 'invite', 'user-usage', 'workspace-usage'] },
  { title: 'groupOperations', ids: ['health', 'support', 'incidents', 'analytics', 'communications', 'sync-guide', 'imports', 'commerce', 'templates'] },
  { title: 'groupAccess', ids: ['change-password', 'create-user', 'sso', 'create-sso'] },
] as const;

const navigationIcons = {
  tools: Wrench,
  navigate: Compass,
  users: UsersRound,
  workspaces: PanelsTopLeft,
  invitations: MailOpen,
  guests: UserRound,
  invite: MailPlus,
  'user-usage': Gauge,
  'workspace-usage': HardDrive,
  health: Activity,
  support: LifeBuoy,
  incidents: Siren,
  analytics: ChartNoAxesCombined,
  communications: MessagesSquare,
  'sync-guide': RefreshCw,
  imports: FileUp,
  commerce: ReceiptText,
  templates: GalleryVerticalEnd,
  'change-password': KeyRound,
  'create-user': UserRoundPlus,
  sso: ShieldCheck,
  'create-sso': ShieldPlus,
} as const;

export function AdminShell({
  assetBase,
  copy,
  dashboardUrl,
  analyticsUrl,
  supportUrl,
  incidentsUrl,
  logoutUrl,
  navItems,
  panelHtml,
  profileUrl,
  userEmail,
  userPanelUrl,
}: AdminShellProps) {
  const [selectedSection, setSelectedSection] = useState('dashboard');
  const [canRetry, setCanRetry] = useState(false);
  const enhancedPanelRoot = useRef<Root | null>(null);
  const failedRequest = useRef<HTMLElement | null>(null);
  const itemById = useMemo(() => new Map(navItems.map((item) => [item.id, item])), [navItems]);

  const navigate = (id: string) => {
    failedRequest.current = null;
    setCanRetry(false);
    const navigationStatus = document.getElementById('admin-navigation-status');
    if (navigationStatus) navigationStatus.textContent = '';
    if (id === 'support' || id === 'incidents' || id === 'analytics' || id === 'communications' || id === 'invite') {
      const panel = document.getElementById('sidebar-content');
      if (!panel) return;
      enhancedPanelRoot.current?.unmount();
      enhancedPanelRoot.current = null;
      panel.innerHTML = `<section data-console-section="${id}"></section>`;
      panel.dispatchEvent(new Event('htmx:afterSettle'));
      return;
    }
    document.getElementById(`console-legacy-nav-${id}`)?.click();
  };

  useEffect(() => {
    const panel = document.getElementById('sidebar-content');
    if (!panel) return;
    const htmx = (window as Window & { htmx?: { process: (element: Element) => void } }).htmx;
    let lastServerHtml = panelHtml;
    panel.innerHTML = panelHtml;

    const releaseTemplateRoot = () => {
      enhancedPanelRoot.current?.unmount();
      enhancedPanelRoot.current = null;
    };

    const updateSelectedSection = () => {
      const section = panel.querySelector<HTMLElement>(':scope > [data-console-section]')?.dataset.consoleSection;
      setSelectedSection(section === 'workspace-members' ? 'workspaces' : section ?? 'dashboard');
      if (section === 'support' || section === 'incidents' || section === 'analytics' || section === 'communications') {
        lastServerHtml = panel.innerHTML;
        const root = enhancedPanelRoot.current ?? createRoot(panel);
        enhancedPanelRoot.current = root;
        root.render(
          <AdminLazyModuleErrorBoundary
            fallback={(
              <AdminUnavailablePanel
                description=""
                message={copy.failed}
                onRetry={() => window.location.reload()}
                retryLabel={copy.retry}
                section={section}
                title={copy.modules[section].title}
              />
            )}
          >
            <Suspense fallback={<AdminModuleLoading loading={copy.loading} section={section} title={copy.modules[section].title} />}>
              <AdminModuleStatus
                analyticsUrl={analyticsUrl}
                copy={copy.modules[section]}
                incidentsUrl={incidentsUrl}
                section={section}
                supportUrl={supportUrl}
              />
            </Suspense>
          </AdminLazyModuleErrorBoundary>,
        );
        return;
      }
      if (section === 'dashboard' || section === 'tools') {
        const sectionElement = panel.querySelector<HTMLElement>(`:scope > [data-console-section="${section}"]`);
        const dashboardElement = section === 'dashboard' ? sectionElement : null;
        const serviceElement = section === 'dashboard'
          ? panel.querySelector<HTMLElement>(':scope > [data-console-section="tools"]')
          : sectionElement;
        if (!sectionElement) return;
        const metrics: AdminMetric[] = dashboardElement
          ? [...dashboardElement.querySelectorAll<HTMLElement>('.admin-dashboard-metric')].map((metric, index) => ({
              id: `metric-${index}`,
              label: metric.querySelector('dt')?.textContent?.trim() ?? '',
              value: metric.querySelector('dd')?.textContent?.trim() ?? '',
            }))
          : [];
        const services: AdminService[] = serviceElement
          ? [...serviceElement.querySelectorAll<HTMLLIElement>('.admin-service-list li')].map((service, index) => {
              const link = service.querySelector<HTMLAnchorElement>('a');
              return {
                id: `service-${index}`,
                name: service.querySelector('h3')?.textContent?.trim() ?? '',
                description: service.querySelector('p')?.textContent?.trim() ?? '',
                href: link?.getAttribute('href') ?? '',
                action: link?.textContent?.trim() ?? '',
              };
            })
          : [];
        const title = sectionElement.querySelector('h2')?.textContent?.trim() ?? '';
        const description = sectionElement.querySelector(':scope > p')?.textContent?.trim() ?? '';
        const serviceHeading = serviceElement?.querySelector('h2')?.textContent?.trim() ?? '';
        const serviceDescription = serviceElement?.querySelector(':scope > p')?.textContent?.trim() ?? '';
        lastServerHtml = panel.innerHTML;
        const root = enhancedPanelRoot.current ?? createRoot(panel);
        enhancedPanelRoot.current = root;
        const dashboard = (
          <AdminDashboard
            analyticsCopy={copy.dashboardAnalytics}
            analyticsUrl={analyticsUrl}
            description={description}
            metrics={metrics}
            onOpenAnalytics={() => navigate('analytics')}
            section={section}
            serviceDescription={serviceDescription}
            serviceHeading={serviceHeading}
            services={services}
            title={title}
          />
        );
        if (document.documentElement.hasAttribute('data-console-ui-loading')) {
          flushSync(() => root.render(dashboard));
          document.documentElement.removeAttribute('data-console-ui-loading');
        } else {
          root.render(dashboard);
        }
        return;
      }

      if (section === 'users' || section === 'workspaces' || section === 'invitations' || section === 'guests'
        || section === 'workspace-members' || section === 'user-usage' || section === 'workspace-usage'
        || section === 'imports' || section === 'sso') {
        const directoryElement = panel.querySelector<HTMLElement>(`:scope > [data-console-section="${section}"]`);
        if (directoryElement?.dataset.consoleUnavailable === 'true') {
          const unavailableMessage = directoryElement.querySelector<HTMLElement>(':scope > .admin-console-unavailable-message');
          const title = directoryElement.querySelector<HTMLElement>(':scope > h2')?.textContent?.trim() ?? '';
          const description = [...directoryElement.children]
            .find((child) => child.tagName === 'P' && child !== unavailableMessage)?.textContent?.trim() ?? '';
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(
            <AdminUnavailablePanel
              description={description}
              message={unavailableMessage?.textContent?.trim() ?? ''}
              onRetry={() => document.getElementById(`console-legacy-nav-${section}`)?.click()}
              retryLabel={copy.retry}
              section={section}
              title={title}
            />,
          );
          return;
        }
        const directory = directoryElement ? readAdminDirectory(directoryElement, copy.directory.actions) : null;
        if (directory) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(
            <AdminLazyModuleErrorBoundary
              fallback={(
                <AdminUnavailablePanel
                  description={directory.description}
                  message={copy.failed}
                  onRetry={() => document.getElementById(`console-legacy-nav-${section}`)?.click()}
                  retryLabel={copy.retry}
                  section={section}
                  title={directory.title}
                />
              )}
            >
              <Suspense fallback={<AdminModuleLoading loading={copy.loading} section={section} title={directory.title} />}>
                <AdminDirectoryPage copy={copy.directory} model={directory} />
              </Suspense>
            </AdminLazyModuleErrorBoundary>,
          );
          return;
        }
      }

      if (section === 'health') {
        const healthElement = panel.querySelector<HTMLElement>(':scope > [data-console-section="health"]');
        const health = healthElement ? readAdminHealth(healthElement) : null;
        if (health) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(<AdminHealth copy={copy.health} model={health} />);
          return;
        }
      }

      if (section === 'sso') {
        const detailElement = panel.querySelector<HTMLElement>(':scope > [data-console-section="sso"]');
        const detail = detailElement ? readAdminSsoDetail(detailElement) : null;
        if (detail) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(<AdminSsoDetail model={detail} />);
          return;
        }
      }

      if (section === 'users') {
        const detailElement = panel.querySelector<HTMLElement>(':scope > [data-console-section="users"]');
        const detail = detailElement ? readAdminUserDetail(detailElement) : null;
        if (detail) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(<AdminUserDetail copy={copy.userDetail} model={detail} />);
          return;
        }
      }

      if (section === 'invite') {
        const inviteElement = panel.querySelector<HTMLElement>(':scope > [data-console-section="invite"]');
        const invite = inviteElement ? readAdminInvite(inviteElement) : null;
        if (invite) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(
            <AdminLazyModuleErrorBoundary
              fallback={(
                <AdminUnavailablePanel
                  description=""
                  message={copy.failed}
                  onRetry={() => document.getElementById('console-legacy-nav-invite')?.click()}
                  retryLabel={copy.retry}
                  section="invite"
                  title={invite.title}
                />
              )}
            >
              <Suspense fallback={<AdminModuleLoading loading={copy.loading} section="invite" title={invite.title} />}>
                <AdminInvitePage copy={copy.invite} model={invite} />
              </Suspense>
            </AdminLazyModuleErrorBoundary>,
          );
          return;
        }
        lastServerHtml = panel.innerHTML;
        const root = enhancedPanelRoot.current ?? createRoot(panel);
        enhancedPanelRoot.current = root;
        root.render(
          <AdminLazyModuleErrorBoundary
            fallback={(
              <AdminUnavailablePanel
                description={copy.invite.global.description}
                message={copy.failed}
                onRetry={() => document.getElementById('console-legacy-nav-invite')?.click()}
                retryLabel={copy.retry}
                section="invite"
                title={copy.invite.global.title}
              />
            )}
          >
            <Suspense fallback={<AdminModuleLoading loading={copy.loading} section="invite" title={copy.invite.global.title} />}>
              <AdminGlobalInvitePage copy={copy.invite.global} />
            </Suspense>
          </AdminLazyModuleErrorBoundary>,
        );
        return;
      }

      if (section === 'change-password' || section === 'create-user' || section === 'create-sso') {
        const formElement = panel.querySelector<HTMLElement>(`:scope > [data-console-section="${section}"]`);
        const form = formElement ? readAdminServerForm(formElement) : null;
        if (form) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(<AdminServerForm model={form} requiredText={copy.fieldRequired} />);
          return;
        }
      }

      if (section === 'commerce') {
        const commerceElement = panel.querySelector<HTMLElement>(':scope > [data-console-section="commerce"]');
        const commerce = commerceElement ? readAdminCommerce(commerceElement) : null;
        if (commerce) {
          lastServerHtml = panel.innerHTML;
          const root = enhancedPanelRoot.current ?? createRoot(panel);
          enhancedPanelRoot.current = root;
          root.render(
            <AdminLazyModuleErrorBoundary
              fallback={(
                <AdminUnavailablePanel
                  description={commerce.description}
                  message={copy.failed}
                  onRetry={() => document.getElementById('console-legacy-nav-commerce')?.click()}
                  retryLabel={copy.retry}
                  section="commerce"
                  title={commerce.title}
                />
              )}
            >
              <Suspense fallback={<AdminModuleLoading loading={copy.loading} section="commerce" title={commerce.title} />}>
                <AdminCommercePage copy={copy.commerce} model={commerce} />
              </Suspense>
            </AdminLazyModuleErrorBoundary>,
          );
          return;
        }
      }

      if (section !== 'templates') {
        releaseTemplateRoot();
        lastServerHtml = panel.innerHTML;
        return;
      }

      const templateSection = panel.querySelector<HTMLElement>(':scope > [data-console-section="templates"]');
      if (!templateSection) return;
      const canManage = templateSection.dataset.templateCanManage === 'true';
      const rows = [...templateSection.querySelectorAll<HTMLTableRowElement>('tbody tr')]
        .map((row, index): AdminTemplateRow => {
          const actions = [...row.querySelectorAll<HTMLAnchorElement>('td a')];
          return {
            id: row.dataset.templateId ?? `template-${index}`,
            name: row.querySelector('th[scope="row"]')?.textContent?.trim() ?? '',
            description: row.querySelector('td')?.textContent?.trim() ?? '',
            descriptionMissing: row.querySelector('td')?.getAttribute('data-template-description-missing') === 'true',
            previewUrl: actions[0]?.getAttribute('href') ?? '',
            editUrl: actions[1]?.getAttribute('href') ?? '',
          };
        });
      const addUrl = templateSection.querySelector<HTMLAnchorElement>('p > a')?.getAttribute('href') ?? '';
      const categoryApiUrl = templateSection.dataset.templateCategoryApiUrl ?? '';
      const templateApiUrl = templateSection.dataset.templateApiUrl ?? '';
      const creatorApiUrl = templateSection.dataset.templateCreatorApiUrl ?? '';
      lastServerHtml = panel.innerHTML;
      const root = enhancedPanelRoot.current ?? createRoot(panel);
      enhancedPanelRoot.current = root;
      root.render(
        <AdminLazyModuleErrorBoundary
          fallback={(
            <AdminUnavailablePanel
              description=""
              message={copy.templates.templateLoadFailed}
              onRetry={() => window.location.reload()}
              retryLabel={copy.retry}
              section="templates"
              title={copy.templates.title}
            />
          )}
        >
          <Suspense fallback={<Text role="status">{copy.loading}</Text>}>
            <AdminTemplates addUrl={addUrl} categoryApiUrl={categoryApiUrl} creatorApiUrl={creatorApiUrl} templateApiUrl={templateApiUrl} canManage={canManage} copy={copy.templates} rows={rows} />
          </Suspense>
        </AdminLazyModuleErrorBoundary>,
      );
    };

    const beforeRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ target?: Element; elt?: Element }>).detail;
      if (detail?.target === panel) {
        releaseTemplateRoot();
        failedRequest.current = detail.elt instanceof HTMLElement ? detail.elt : null;
        setCanRetry(false);
        const status = document.getElementById('admin-navigation-status');
        if (status) status.textContent = '';
      }
    };
    const afterRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ target?: Element; failed?: boolean; elt?: Element; xhr?: { status?: number } }>).detail;
      const refreshSection = detail?.elt instanceof HTMLElement ? detail.elt.dataset.consoleRefreshNav : undefined;
      const refreshControl = detail?.elt instanceof HTMLElement ? detail.elt.dataset.consoleRefreshControl : undefined;
      if (!detail?.failed && refreshControl) {
        document.getElementById(refreshControl)?.click();
      } else if (!detail?.failed && refreshSection) {
        document.getElementById(`console-legacy-nav-${refreshSection}`)?.click();
      }
      if (detail?.target === panel && detail.failed) {
        releaseTemplateRoot();
        panel.innerHTML = lastServerHtml;
        updateSelectedSection();
        failedRequest.current = detail.elt instanceof HTMLElement ? detail.elt : failedRequest.current;
        setCanRetry(failedRequest.current !== null);
        const status = document.getElementById('admin-navigation-status');
        if (status) {
          const responseStatus = detail.xhr?.status;
          status.textContent = responseStatus ? `${copy.failed} ${copy.failedStatus} ${responseStatus}` : copy.failed;
        }
      } else if (detail?.target === panel) {
        failedRequest.current = null;
        setCanRetry(false);
        const status = document.getElementById('admin-navigation-status');
        if (status) status.textContent = '';
      }
    };

    document.body.addEventListener('htmx:beforeSend', beforeRequest);
    document.body.addEventListener('htmx:afterRequest', afterRequest);
    panel.addEventListener('htmx:afterSettle', updateSelectedSection);
    htmx?.process(document.getElementById('console-legacy-nav') ?? panel);
    updateSelectedSection();
    return () => {
      document.body.removeEventListener('htmx:beforeSend', beforeRequest);
      panel.removeEventListener('htmx:afterSettle', updateSelectedSection);
      document.body.removeEventListener('htmx:afterRequest', afterRequest);
      const root = enhancedPanelRoot.current;
      enhancedPanelRoot.current = null;
      if (root) queueMicrotask(() => root.unmount());
    };
  }, []);

  const sideNav = (
    <SideNav
      collapsible
      resizable={{ defaultWidth: 272, minWidth: 224, maxWidth: 360 }}
      header={
        <SideNavHeading
          heading={copy.management}
          icon={<img alt="" className="console-shell-mark" src={`${assetBase}/hambaft-console-mark.svg`} />}
          headingHref={dashboardUrl}
        />
      }
      footer={userEmail ? <Text className="console-shell-account" dir="ltr" size="sm" type="supporting">{userEmail}</Text> : undefined}
    >
      <SideNavSection title={copy.groupCore}>
        <SideNavItem
          href={dashboardUrl}
          icon={<LayoutDashboard aria-hidden="true" size={16} />}
          isSelected={selectedSection === 'dashboard'}
          label={copy.dashboard}
          size="sm"
        />
        {groups[0].ids.map((id) => {
          const item = itemById.get(id);
          if (!item) return null;
          const Icon = navigationIcons[id as keyof typeof navigationIcons];
          return (
            <div data-console-nav-control={item.id} key={item.id}>
              <SideNavItem
                icon={Icon ? <Icon aria-hidden="true" size={16} /> : undefined}
                isSelected={selectedSection === item.id}
                label={copy.nav[item.id] ?? item.label}
                onClick={() => navigate(item.id)}
                size="sm"
              />
            </div>
          );
        })}
      </SideNavSection>
      {groups.slice(1).map((group) => (
        <SideNavSection key={group.title} title={copy[group.title]}>
          {group.ids.map((id) => {
            const item = itemById.get(id);
            if (!item) return null;
            const Icon = navigationIcons[id as keyof typeof navigationIcons];
            return (
              <div data-console-nav-control={item.id} key={item.id}>
                <SideNavItem
                  icon={Icon ? <Icon aria-hidden="true" size={16} /> : undefined}
                  isSelected={selectedSection === item.id}
                  label={copy.nav[item.id] ?? item.label}
                  onClick={() => navigate(item.id)}
                  size="sm"
                />
              </div>
            );
          })}
        </SideNavSection>
      ))}
    </SideNav>
  );

  return (
    <InternationalizationProvider
      dir={document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr'}
      locale={document.documentElement.lang === 'en' ? 'en-US' : 'fa-IR'}
    >
      <Theme mode="system" theme={neutralTheme}>
        <AppShell
          contentPadding={0}
          height="auto"
          mobileNav={{ content: sideNav, hasToggle: true, breakpoint: 'md' }}
          sideNav={sideNav}
          topNav={
            <TopNav
              endContent={
                <div className="console-shell-actions">
                  <span data-console-nav-control="self-profile">
                    <Button
                      className="console-shell-action-button"
                      icon={<UserRound aria-hidden="true" size={16} />}
                      label={copy.profile}
                      onClick={() => document.getElementById('console-legacy-profile')?.click()}
                      size="sm"
                      variant="ghost"
                    />
                  </span>
                  <Button
                    className="console-shell-action-button"
                    href={userPanelUrl}
                    icon={<ExternalLink aria-hidden="true" size={16} />}
                    label={copy.userPanel}
                    size="sm"
                    variant="secondary"
                  />
                  <Button
                    className="console-shell-action-button"
                    icon={<LogOut aria-hidden="true" size={16} />}
                    label={copy.logout}
                    onClick={() => document.getElementById('console-legacy-logout')?.click()}
                    size="sm"
                    variant="ghost"
                  />
                </div>
              }
              heading={
                <a className="console-shell-brand" href={dashboardUrl}>
                  <img alt="" className="console-shell-mark" src={`${assetBase}/hambaft-console-mark.svg`} />
                  <span>{copy.brand}</span>
                </a>
              }
              label={copy.navigationLabel}
            />
          }
          variant="surface"
        >
          <div className="console-shell-content">
            <a className="console-shell-skip" href="#sidebar-content">{copy.skipToContent}</a>
            <div className="console-shell-navigation-feedback">
              <p
                aria-atomic="true"
                className="console-shell-navigation-status"
                data-failed={copy.failed}
                data-loading={copy.loading}
                id="admin-navigation-status"
                role="status"
              />
              {canRetry && (
                <Button
                  icon={<RefreshCw aria-hidden="true" size={16} />}
                  label={copy.retry}
                  onClick={() => failedRequest.current?.click()}
                  size="sm"
                  variant="secondary"
                />
              )}
            </div>
            <div aria-label={copy.management} className="console-shell-panel" id="sidebar-content" role="region" tabIndex={-1} />
          </div>
          <nav aria-hidden="true" hidden id="console-legacy-nav">
            {navItems.filter((item) => !item.href.startsWith('#')).map((item) => (
              <button
                data-console-nav={item.id}
                hx-get={item.href}
                hx-target="#sidebar-content"
                id={`console-legacy-nav-${item.id}`}
                key={item.id}
                type="button"
              />
            ))}
            <button
              data-console-nav="self-profile"
              hx-get={profileUrl}
              hx-target="#sidebar-content"
              id="console-legacy-profile"
              type="button"
            />
            <button hx-post={logoutUrl} hx-target="#none" id="console-legacy-logout" type="button" />
          </nav>
        </AppShell>
      </Theme>
    </InternationalizationProvider>
  );
}
