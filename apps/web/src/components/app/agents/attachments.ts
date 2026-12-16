import type { ChatAttachment } from './api';

const images = ['image/png','image/jpeg','image/webp'];
const textFile = /\.(txt|md|markdown|csv|json|log)$/i;

export function readChatAttachment(file: File): Promise<ChatAttachment> {
  const image = images.includes(file.type);

  if ((!image && !textFile.test(file.name)) || file.size > (image ? 2 * 1024 * 1024 : 80000))
    return Promise.reject(new Error('invalid_attachment'));
  return new Promise((resolve,reject) => {
    const reader = new FileReader();

    reader.onerror = () => reject(new Error('invalid_attachment'));
    reader.onload = () => {
      const value = String(reader.result ?? '');

      if (image) resolve({ name:file.name, mediaType:file.type, data:value.slice(value.indexOf(',')+1) });
      else if (value.length && value.length <= 20000 && !value.includes('\0')) resolve({ name:file.name, mediaType:'text/plain', text:value });
      else reject(new Error('invalid_attachment'));
    };
    if (image) reader.readAsDataURL(file);
    else reader.readAsText(file);
  });
}
