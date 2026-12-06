import { collectEvent, DownloadParams, EventName } from '@/lib/collect';
import { queueAppFlowyDesktopDownload } from '@/lib/legacy-download-handoff';

export function parseDownloadUrl(url: string): DownloadParams {
  const infos = url.split('/Appflowy-')[1].split('-');
  const [version, platform, archAndExtension] = infos;
  const [arch, fileExtension] = archAndExtension.split('.');

  return {
    version,
    platform,
    arch,
    file_extension: fileExtension,
  };
}

export function download(url: string, transfer = true, isMobile = false) {
  const a = document.createElement('a');

  if (isMobile) {
    a.href = url;
    a.target = '_blank';
  } else {
    // Hand off to /downloaded, which fires the actual download (and the collect event)
    // via `download(url, false)`.
    if (transfer) {
      if (!queueAppFlowyDesktopDownload(url)) {
        a.href = 'https://appflowy.com/download';
      } else {
        a.href = '/downloaded';
      }
    } else {
      a.href = url;
      const params = parseDownloadUrl(url);

      collectEvent(EventName.download, params);
    }
  }

  document.body.appendChild(a);
  a.style.display = 'none';
  a.click();
  document.body.removeChild(a);
}
