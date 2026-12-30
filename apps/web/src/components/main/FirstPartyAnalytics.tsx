import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { defaultConfig } from '@/application/services/js-services/http/cloud-config';
import { analyticsClickDimensions, analyticsRouteKey, sendFirstPartyAnalyticsEvent } from '@/components/main/first-party-analytics';

const trackedNavigationKeys = new Set<string>();

export default function FirstPartyAnalytics() {
  const { key, pathname, search } = useLocation();

  useEffect(() => {
    const baseUrl = defaultConfig.hambaftCoreBaseURL;

    if (!baseUrl || document.visibilityState === 'hidden') return;

    const route = analyticsRouteKey(pathname, search);

    if (!trackedNavigationKeys.has(key)) {
      trackedNavigationKeys.add(key);
      if (trackedNavigationKeys.size > 500) trackedNavigationKeys.delete(trackedNavigationKeys.values().next().value as string);
      void sendFirstPartyAnalyticsEvent(baseUrl, {
        event_type: 'page_view',
        route_key: route,
        placement_key: 'page',
        control_type: 'none',
      });

      const main = document.querySelector<HTMLElement>('main, [role="main"]');

      if (main) {
        const bounds = main.getBoundingClientRect();
        const visible = bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.right > 0
          && bounds.top < window.innerHeight && bounds.left < window.innerWidth;

        if (visible) {
          void sendFirstPartyAnalyticsEvent(baseUrl, {
            event_type: 'impression',
            route_key: route,
            placement_key: 'content',
            control_type: 'none',
          });
        }
      }
    }

    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const dimensions = analyticsClickDimensions(event.target);

      if (!dimensions) return;
      void sendFirstPartyAnalyticsEvent(baseUrl, {
        event_type: 'click',
        route_key: route,
        ...dimensions,
      });
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [key, pathname, search]);

  return null;
}
