import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

export const SERVER_DIR = fileURLToPath(new URL('../../', import.meta.url));
export function storagePaths(env = process.env) {
  let url;
  try { url = new URL(env.DATABASE_URL); } catch { /* Report configuration without exposing its value. */ }
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection URL.');
  }
  return { uploads: path.resolve(env.UPLOADS_DIR || path.join(SERVER_DIR, 'uploads')) };
}

export function within(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

export function warnStorage(env = process.env, warn = console.warn) {
  try {
    const { uploads } = storagePaths(env);
    if (within(SERVER_DIR, uploads) || within(tmpdir(), uploads) || /(^|[/\\])(tmp|temp|var[/\\]tmp|run|cache|\.cache)([/\\]|$)/i.test(uploads)) {
      warn('[STORAGE WARNING] uploads: ' + uploads + " looks ephemeral or checkout-local. Configure UPLOADS_DIR on durable mounted storage; redeploys may erase files. Back up uploads separately and use the PostgreSQL hosting provider's database backups.");
    }
  } catch (error) { warn('[STORAGE WARNING] ' + error.message); }
}
