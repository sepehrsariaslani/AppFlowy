import { useEffect, useState } from 'react';

import { APP_EVENTS } from '@/application/constants';
import { useDatabaseContext } from '@/application/database-yjs/context';
import { EventType, on } from '@/application/session/event';
import { captureTokenSession, isTokenSessionCurrent } from '@/application/session/token';
import type { View } from '@/application/types';

/** Only return live metadata confirmed for the current view, workspace and session. */
export function useNativeViewExtra(enabled: boolean) {
  const { activeViewId, databasePageId, workspaceId, loadViewMeta, eventEmitter } = useDatabaseContext();
  const viewId = activeViewId || databasePageId;
  const session = captureTokenSession();
  const scope = JSON.stringify([session.generation, session.userId, workspaceId, viewId]);
  const [loaded, setLoaded] = useState<{ scope: string; extra: unknown }>();

  useEffect(() => {
    if (!enabled || !viewId || !workspaceId || !loadViewMeta) return;
    const witness = captureTokenSession();
    let currentRequest = 0;
    let revoked = false;
    let disposed = false;
    const clear = () => {
      currentRequest += 1;
      setLoaded({ scope, extra: null });
    };
    const revoke = () => {
      revoked = true;
      clear();
    };
    const refresh = () => {
      if (revoked || disposed || !isTokenSessionCurrent(witness)) return;
      const revision = ++currentRequest;

      void loadViewMeta(viewId, undefined, { authoritative: true })
        .then((view) => {
          if (disposed || revision !== currentRequest || !isTokenSessionCurrent(witness)) return;
          if (!view || view.view_id !== viewId || (view.workspace_id && view.workspace_id !== workspaceId)) {
            setLoaded({ scope, extra: null });
            return;
          }
          setLoaded({ scope, extra: view.extra });
        })
        .catch(() => {
          if (!disposed && revision === currentRequest && isTokenSessionCurrent(witness)) clear();
        });
    };
    const onMeta = (view?: View) => {
      if (!view || view.view_id === viewId) refresh();
    };
    const onPermission = () => {
      clear();
      refresh();
    };
    const restore = () => {
      revoked = false;
      refresh();
    };

    refresh();
    eventEmitter?.on(APP_EVENTS.VIEW_META_CHANGED, onMeta);
    eventEmitter?.on(APP_EVENTS.PERMISSION_CHANGED, onPermission);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_REVOKED, revoke);
    eventEmitter?.on(APP_EVENTS.VIEW_ACCESS_RESTORED, restore);
    const stopInvalid = on(EventType.SESSION_INVALID, revoke);
    const stopExpired = on(EventType.SESSION_EXPIRED, revoke);
    const stopRefresh = on(EventType.SESSION_REFRESH, onPermission);

    return () => {
      disposed = true;
      eventEmitter?.off(APP_EVENTS.VIEW_META_CHANGED, onMeta);
      eventEmitter?.off(APP_EVENTS.PERMISSION_CHANGED, onPermission);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_REVOKED, revoke);
      eventEmitter?.off(APP_EVENTS.VIEW_ACCESS_RESTORED, restore);
      stopInvalid();
      stopExpired();
      stopRefresh();
    };
  }, [enabled, eventEmitter, loadViewMeta, scope, viewId, workspaceId]);

  return { scope, extra: enabled && loaded?.scope === scope ? loaded.extra : null };
}
