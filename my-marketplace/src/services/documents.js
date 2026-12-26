import { translate } from '../i18n/language.js';
import apiClient from './api';

export async function downloadPrivateDocument(value) {
  try {
    // Check the raw path too, since URL parsing can collapse traversal segments.
    const rawPath = value.replace(/^https?:\/\/[^/\\?#@\s]+/i, '');
    const url = new URL(value, window.location.origin);
    const match = /^\/api\/uploads\/documents\/([\w-]+\.[a-zA-Z]+)$/.exec(url.pathname);
    if (!match || !/\.(?:jpg|jpeg|png|gif|webp|pdf)$/i.test(match[1]) ||
        (rawPath !== url.pathname && rawPath !== url.pathname.slice(1))) {
      throw new Error('Invalid document URL');
    }
    const filename = match[1];
    // A saved proxy host or scheme must never determine where the bearer token goes.
    const response = await apiClient.get(`/uploads/documents/${filename}`, { responseType: 'blob' });
    const objectUrl = URL.createObjectURL(response.data);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
  } catch {
    alert(translate('couldNotLoadDocumentLogInAs'));
  }
}
