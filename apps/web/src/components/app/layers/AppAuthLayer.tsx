import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { UserService, WorkspaceService } from '@/application/services/domains';
import { buildLoginUrl, isAuthPath } from '@/application/session/sign_in';
import { invalidToken } from '@/application/session/token';
import { UserWorkspaceInfo } from '@/application/types';
import { determineErrorType, ErrorType } from '@/application/utils/error-utils';
import { AFConfigContext } from '@/components/main/app.hooks';
import { getActiveApiBaseURL } from '@/utils/active-api-base-url';
import { Log } from '@/utils/log';

import { ClientCompatibilityProvider } from '../compatibility/ClientCompatibility';
import { AuthInternalContext, AuthInternalContextType } from '../contexts/AuthInternalContext';
import { useServerInfo } from '../hooks/useServerInfo';
import { SignupOnboardingGate } from './SignupOnboardingGate';

interface AppAuthLayerProps {
  children: React.ReactNode;
}

const RETRY_WORKSPACE_INFO_DELAY_MS = 5000;
// Minimum age of the loaded workspace info before a focus/visibility/online
// event triggers a background revalidation.
const REVALIDATE_WORKSPACE_INFO_MIN_AGE_MS = 30_000;

type LoadWorkspaceInfoOptions = { force?: boolean; accept?: () => boolean };

function isRetryableWorkspaceInfoError(error: Error): boolean {
  const appError = determineErrorType(error);

  return (
    appError.type === ErrorType.NetworkError ||
    appError.type === ErrorType.ServerError ||
    appError.type === ErrorType.Timeout ||
    appError.type === ErrorType.Unknown
  );
}

/**
 * OAuth Login Flow:
 *
 * 1. User completes Google OAuth → redirects to /auth/callback#access_token=...&refresh_token=...
 * 2. LoginAuth component calls service.loginAuth()
 * 3. signInWithUrl() clears old expired token, then extracts new tokens, calls verifyToken(), then refreshToken()
 * 4. refreshToken() saves token to localStorage via saveGoTrueAuth()
 * 5. SESSION_VALID event is emitted → AppConfig sets isAuthenticated = true
 * 6. afterAuth() does full page navigation: window.location.href = '/app'
 * 7. Page reloads with token in localStorage
 * 8. AppConfig mounts with initial state: isAuthenticated = isTokenValid() (should be TRUE)
 * 9. AppAuthLayer effect runs → sees authenticated user → no logout
 * 10. AppWorkspaceRedirect component loads workspace info and redirects to /app/:workspaceId
 *
 * AppConfig owns the single authentication state. This layer consumes that
 * state and redirects immediately when an app route becomes unauthenticated.
 *
 * AppProvider mounts this layer with `key={authenticatedUserId}`, so every
 * sign-in, sign-out, or account switch remounts it (and every layer below)
 * with fresh state. Nothing here has to reset account-scoped state by hand.
 */

// First layer: Authentication and service initialization
// Handles user authentication, workspace info, and service setup
// Does not depend on workspace ID - establishes basic authentication context
export const AppAuthLayer: React.FC<AppAuthLayerProps> = ({ children }) => {
  const context = useContext(AFConfigContext);
  const hasConfigContext = context !== undefined;
  const isAuthenticated = context?.isAuthenticated;
  const location = useLocation();
  const navigate = useNavigate();
  const params = useParams();

  const [userWorkspaceInfo, setUserWorkspaceInfo] = useState<UserWorkspaceInfo | undefined>(undefined);
  const [workspaceInfoError, setWorkspaceInfoError] = useState<Error | undefined>(undefined);
  const activeServerUrl = getActiveApiBaseURL();
  const serverInfo = useServerInfo(!!isAuthenticated, activeServerUrl);
  const enablePageHistory = serverInfo.info?.enable_page_history ??
    (serverInfo.status === 'unavailable' || serverInfo.status === 'unsupported' ? true : undefined);
  const enableDatabaseHistory = serverInfo.info?.enable_database_history === true;
  const databaseHistoryCapabilityLoaded = serverInfo.status === 'available' || serverInfo.status === 'unsupported';

  const aiEnabled = serverInfo.status === 'loading' ? false : serverInfo.info?.ai_enabled ?? true;
  const maxUpdateBytes = serverInfo.info?.max_update_bytes;
  const maxSlowSyncUpdateBytes = serverInfo.info?.max_slow_sync_update_bytes;
  const syncLimitsLoaded = serverInfo.status === 'available';
  const supportsRealtimeUpdateAck = serverInfo.info?.supports_realtime_update_ack === true;
  const workspaceInfoPromiseRef = useRef<Promise<UserWorkspaceInfo | undefined> | null>(null);
  const workspaceInfoRequestIdRef = useRef(0);
  const workspaceInfoLoadedAtRef = useRef(0);
  const pendingWorkspaceChangeRef = useRef<string | null>(null);
  // WorkspaceService.open changes the server-side selection, so serialize it
  // across both explicit switches and URL-driven history navigation.
  const openQueueRef = useRef<Promise<void>>(Promise.resolve());
  const openIntentRef = useRef(0);
  const mountedRef = useRef(true);
  const pendingOriginRef = useRef<string | undefined>();
  const autoOpenTargetRef = useRef<string | null>(null);
  const attemptedWorkspaceOpenRef = useRef<string | null>(null);
  const lastUrlWorkspaceRef = useRef<string | undefined>();
  const [selectionError, setSelectionError] = useState<{ workspaceId: string; error: Error }>();
  const [selectionRetry, setSelectionRetry] = useState(0);
  useLayoutEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      openIntentRef.current += 1;
      pendingWorkspaceChangeRef.current = null;
      autoOpenTargetRef.current = null;
      attemptedWorkspaceOpenRef.current = null;
      lastUrlWorkspaceRef.current = undefined;
    };
  }, []);
  const urlWorkspaceRef = useRef(params.workspaceId);
  urlWorkspaceRef.current = params.workspaceId;
  const enqueueOpen = useCallback((operation: () => Promise<void>) => {
    const result = openQueueRef.current.then(operation);
    openQueueRef.current = result.catch(() => undefined);
    return result;
  }, []);

  // Calculate current workspace ID from URL params or user info
  const currentWorkspaceId = useMemo(
    () => params.workspaceId || userWorkspaceInfo?.selectedWorkspace.id,
    [params.workspaceId, userWorkspaceInfo?.selectedWorkspace.id]
  );

  // Handle user logout
  const logout = useCallback(() => {
    invalidToken();
    navigate(buildLoginUrl({ redirectTo: window.location.href }));
  }, [navigate]);

  // Load user workspace information
  const loadUserWorkspaceInfo = useCallback(async (options?: LoadWorkspaceInfoOptions) => {
    if (!options?.force && workspaceInfoPromiseRef.current) {
      return workspaceInfoPromiseRef.current;
    }

    const requestId = workspaceInfoRequestIdRef.current + 1;

    workspaceInfoRequestIdRef.current = requestId;
    setWorkspaceInfoError(undefined);

    const promise = Promise.resolve()
      .then(() => UserService.getWorkspaceInfo())
      .then((res) => {
        if (mountedRef.current && workspaceInfoRequestIdRef.current === requestId && (options?.accept?.() ?? true)) {
          workspaceInfoLoadedAtRef.current = Date.now();
          setUserWorkspaceInfo(res);
        }

        return res;
      })
      .catch((e) => {
        Log.error('[AppAuthLayer] Failed to load workspace info:', e);

        if (mountedRef.current && workspaceInfoRequestIdRef.current === requestId && (options?.accept?.() ?? true)) {
          setWorkspaceInfoError(e instanceof Error ? e : new Error(String(e)));
        }

        return undefined;
      })
      .finally(() => {
        if (workspaceInfoPromiseRef.current === promise && workspaceInfoRequestIdRef.current === requestId) {
          workspaceInfoPromiseRef.current = null;
        }
      });

    workspaceInfoPromiseRef.current = promise;
    return promise;
  }, []);

  // Handle workspace change
  const onChangeWorkspace = useCallback(
    async (workspaceId: string) => {
      if (!mountedRef.current) return;
      const intent = ++openIntentRef.current;
      if (userWorkspaceInfo && !userWorkspaceInfo.workspaces.some((w) => w.id === workspaceId)) {
        // Preserve the established direct-entry flow for a newly created workspace.
        window.location.href = `/app/${workspaceId}`;
        return;
      }

      pendingWorkspaceChangeRef.current = workspaceId;
      autoOpenTargetRef.current = null;
      pendingOriginRef.current = urlWorkspaceRef.current;
      setSelectionError(undefined);
      const isCurrent = () => mountedRef.current && openIntentRef.current === intent;
      return enqueueOpen(async () => {
        if (!isCurrent()) return;
        try {
          await WorkspaceService.open(workspaceId);
          if (!isCurrent()) return;

          const workspaceInfo = await loadUserWorkspaceInfo({ force: true, accept: isCurrent });
          if (!isCurrent()) return;

          try { localStorage.removeItem('last_view_id'); } catch { /* Optional legacy preference. */ }

          // Keep the URL transition behind the workspace-info refresh.
          navigate(`/app/${workspaceId}`);
          if (workspaceInfo?.selectedWorkspace.id !== workspaceId) {
            pendingWorkspaceChangeRef.current = null;
          }
        } catch (error) {
          if (!isCurrent()) return;
          pendingWorkspaceChangeRef.current = null;
          // The prior queued open may have changed server selection before
          // this request failed. Refresh instead of trusting an old snapshot.
          await loadUserWorkspaceInfo({ force: true, accept: isCurrent });
          if (isCurrent()) throw error;
        }
      });
    },
    [enqueueOpen, loadUserWorkspaceInfo, navigate, userWorkspaceInfo]
  );

  // AppConfig initializes synchronously from storage and owns all session events,
  // so this layer does not need timer-based token polling or a second auth source.
  useEffect(() => {
    if (!hasConfigContext || isAuthenticated) return;

    // An explicit sign-out invalidates the session before React Router commits
    // its navigation. Read the browser URL as well so this stale render cannot
    // replace `/login?force=true` with a login URL that redirects back to login.
    if (isAuthPath(location.pathname) || isAuthPath(window.location.pathname)) return;

    logout();
  }, [hasConfigContext, isAuthenticated, location.pathname, logout]);

  // Load user workspace info on mount. An unauthenticated
  // instance only exists for the commit in which AppProvider remounts this
  // layer, so there is no account-scoped state to clear here.
  useEffect(() => {
    if (!isAuthenticated) return;

    void loadUserWorkspaceInfo();
  }, [loadUserWorkspaceInfo, isAuthenticated]);

  // If the app boots while the server is down, the first workspace-info request
  // can fail before the workspace layers mount. Keep retrying transient failures
  // so returning services can recover without a manual page refresh.
  useEffect(() => {
    if (!isAuthenticated || userWorkspaceInfo || !workspaceInfoError) return;
    if (!isRetryableWorkspaceInfoError(workspaceInfoError)) return;

    let cancelled = false;

    const retry = () => {
      if (cancelled) return;
      void loadUserWorkspaceInfo();
    };

    const retryTimeoutId = window.setTimeout(retry, RETRY_WORKSPACE_INFO_DELAY_MS);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        retry();
      }
    };

    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      window.clearTimeout(retryTimeoutId);
      window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated, userWorkspaceInfo, workspaceInfoError, loadUserWorkspaceInfo]);

  // Once loaded, the workspace list (names, icons, roles, member counts) is a
  // mount-time snapshot: nothing else re-reads it and there is no membership
  // WebSocket notification. Revalidate on focus/visibility/online (throttled)
  // so changes made on other devices eventually reach a long-lived tab.
  useEffect(() => {
    if (!isAuthenticated || !userWorkspaceInfo) return;

    const revalidate = () => {
      if (Date.now() - workspaceInfoLoadedAtRef.current < REVALIDATE_WORKSPACE_INFO_MIN_AGE_MS) return;
      void loadUserWorkspaceInfo();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        revalidate();
      }
    };

    window.addEventListener('online', revalidate);
    window.addEventListener('focus', revalidate);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('online', revalidate);
      window.removeEventListener('focus', revalidate);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated, userWorkspaceInfo, loadUserWorkspaceInfo]);

  const retryLoadWorkspaceInfo = useCallback(() => loadUserWorkspaceInfo({ force: true }), [loadUserWorkspaceInfo]);
  const refreshUserWorkspaceInfo = useCallback(() => loadUserWorkspaceInfo({ force: true }), [loadUserWorkspaceInfo]);

  // Auto-switch on direct links and browser history. The queue is shared
  // with explicit switching because both mutate the same server selection.
  const retryWorkspaceSelection = useCallback(() => {
    attemptedWorkspaceOpenRef.current = null;
    setSelectionError(undefined);
    setSelectionRetry((revision) => revision + 1);
  }, []);

  useEffect(() => {
    const urlWorkspaceId = params.workspaceId;
    if (!isAuthenticated || !urlWorkspaceId || !userWorkspaceInfo) return;

    const routeChanged = lastUrlWorkspaceRef.current !== urlWorkspaceId;
    if (routeChanged) {
      lastUrlWorkspaceRef.current = urlWorkspaceId;
      attemptedWorkspaceOpenRef.current = null;
    }

    const selectedId = userWorkspaceInfo.selectedWorkspace.id;
    const pendingWorkspaceId = pendingWorkspaceChangeRef.current;
    let reconcile = autoOpenTargetRef.current !== null && autoOpenTargetRef.current !== urlWorkspaceId;

    if (pendingWorkspaceId) {
      if (urlWorkspaceId === pendingWorkspaceId && selectedId === pendingWorkspaceId) {
        pendingWorkspaceChangeRef.current = null;
      } else if (routeChanged && urlWorkspaceId !== pendingOriginRef.current && urlWorkspaceId !== pendingWorkspaceId) {
        // Browser navigation superseded the explicit selection.
        openIntentRef.current += 1;
        pendingWorkspaceChangeRef.current = null;
        reconcile = true;
      } else {
        return;
      }
    }

    if (urlWorkspaceId === selectedId && !reconcile) return;
    if (attemptedWorkspaceOpenRef.current === urlWorkspaceId) return;
    attemptedWorkspaceOpenRef.current = urlWorkspaceId;
    autoOpenTargetRef.current = urlWorkspaceId;
    setSelectionError(undefined);

    const intent = ++openIntentRef.current;
    const isCurrent = () => mountedRef.current && openIntentRef.current === intent && urlWorkspaceRef.current === urlWorkspaceId;
    void enqueueOpen(async () => {
      if (!isCurrent()) return;
      try {
        await WorkspaceService.open(urlWorkspaceId);
        if (!isCurrent()) return;
        const info = await loadUserWorkspaceInfo({ force: true, accept: isCurrent });
        if (isCurrent() && info?.selectedWorkspace.id !== urlWorkspaceId) {
          throw new Error('Workspace selection was not confirmed');
        }
      } catch (error) {
        if (isCurrent()) {
          Log.warn('[AppAuthLayer] failed to open URL workspace', error);
          setSelectionError({ workspaceId: urlWorkspaceId, error: error instanceof Error ? error : new Error(String(error)) });
        }
      } finally {
        if (isCurrent()) autoOpenTargetRef.current = null;
      }
    });
    // The full workspace-info object can refresh without changing selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, params.workspaceId, userWorkspaceInfo?.selectedWorkspace.id, loadUserWorkspaceInfo, enqueueOpen, selectionRetry]);

  // Context value for authentication layer
  const authContextValue: AuthInternalContextType = useMemo(
    () => ({
      userWorkspaceInfo,
      currentWorkspaceId,
      isAuthenticated: !!isAuthenticated,
      enablePageHistory,
      enableDatabaseHistory,
      databaseHistoryCapabilityLoaded,
      aiEnabled,
      maxUpdateBytes,
      maxSlowSyncUpdateBytes,
      syncLimitsLoaded,
      supportsRealtimeUpdateAck,
      onChangeWorkspace,
      workspaceInfoError,
      workspaceSelectionError: selectionError && selectionError.workspaceId === currentWorkspaceId ? selectionError.error : undefined,
      retryWorkspaceSelection,
      retryLoadWorkspaceInfo,
      refreshUserWorkspaceInfo,
    }),
    [
      userWorkspaceInfo,
      currentWorkspaceId,
      isAuthenticated,
      enablePageHistory,
      enableDatabaseHistory,
      databaseHistoryCapabilityLoaded,
      aiEnabled,
      maxUpdateBytes,
      maxSlowSyncUpdateBytes,
      syncLimitsLoaded,
      supportsRealtimeUpdateAck,
      onChangeWorkspace,
      workspaceInfoError,
      selectionError,
      retryWorkspaceSelection,
      retryLoadWorkspaceInfo,
      refreshUserWorkspaceInfo,
    ]
  );

  return (
    <AuthInternalContext.Provider value={authContextValue}>
      <ClientCompatibilityProvider serverInfo={serverInfo.info} serverUrl={activeServerUrl}>
        {children}
        <SignupOnboardingGate isAuthenticated={!!isAuthenticated} workspaceInfo={userWorkspaceInfo} />
      </ClientCompatibilityProvider>
    </AuthInternalContext.Provider>
  );
};
