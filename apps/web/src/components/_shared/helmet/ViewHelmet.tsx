import { useEffect } from 'react';
import { Helmet } from 'react-helmet';
import { useTranslation } from 'react-i18next';

import { ViewIcon, ViewIconType } from '@/application/types';
import { getIconBase64 } from '@/utils/emoji';

function ViewHelmet({ name, icon }: { name?: string; icon?: ViewIcon }) {
  const { t } = useTranslation();

  useEffect(() => {
    const setFavicon = async () => {
      try {
        let url = '/hambaft.svg';
        const link = (document.querySelector("link[rel*='icon']") as HTMLLinkElement) || document.createElement('link');

        if (icon && icon.value) {
          if (icon.ty === ViewIconType.Emoji) {
            const escapedEmoji = icon.value.replace(/[&<>"']/g, (character) => {
              const entities: Record<string, string> = {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&apos;',
              };

              return entities[character];
            });
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><text x="64" y="64" text-anchor="middle" dominant-baseline="central" font-size="104">${escapedEmoji}</text></svg>`;

            url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

            link.type = 'image/svg+xml';
          } else if (icon.ty === ViewIconType.Icon) {
            const { groupName, iconName, color } = JSON.parse(icon.value);
            const id = `${groupName}/${iconName}`;

            url = (await getIconBase64(id, color)) || '';
            link.type = 'image/svg+xml';
          }
        }

        link.rel = 'icon';
        link.href = url;
        document.getElementsByTagName('head')[0].appendChild(link);
      } catch (error) {
        console.error('Error setting favicon:', error);
      }
    };

    void setFavicon();

    return () => {
      const link = document.querySelector("link[rel*='icon']");

      if (link) {
        document.getElementsByTagName('head')[0].removeChild(link);
      }
    };
  }, [icon]);

  const url = window.location.href;

  useEffect(() => {
    const setCanonical = () => {
      let link = document.querySelector("link[rel*='canonical']") as HTMLLinkElement;

      if (link) {
        document.getElementsByTagName('head')[0].removeChild(link);
      }

      let ogLink = document.querySelector("link[rel*='og:url']") as HTMLLinkElement;

      if (ogLink) {
        document.getElementsByTagName('head')[0].removeChild(ogLink);
      }

      link = document.createElement('link');

      link.rel = 'canonical';
      link.href = url;
      document.getElementsByTagName('head')[0].appendChild(link);

      ogLink = document.createElement('link');
      ogLink.rel = 'og:url';
      ogLink.href = url;
      document.getElementsByTagName('head')[0].appendChild(ogLink);
    };

    setCanonical();
  }, [url]);

  if (!name) return null;
  return (
    <Helmet>
      <title>
        {name} | {t('appName')}
      </title>
    </Helmet>
  );
}

export default ViewHelmet;
