import process from 'node:process';
import { localizeMessage, requestLanguage } from '../server/src/lib/language.js';

let setupPromise;

async function setup() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Configure PostgreSQL before starting the API.');
  process.env.UPLOADS_DIR ||= '/tmp/uploads';

  const { validateStartupConfig } = await import('../server/src/lib/security.js');
  validateStartupConfig();

  // Upload paths are captured during import, so import Express only after setting them.
  const { default: app } = await import('../server/src/app.js');
  const { initializeUploads, cleanupOrphanUploads } = await import('../server/src/lib/uploads.js');
  await initializeUploads();
  await cleanupOrphanUploads();
  return app;
}

export default async function handler(req, res) {
  try {
    setupPromise ||= setup();
    const app = await setupPromise;
    return app(req, res);
  } catch {
    console.error('API initialization failed. Check DATABASE_URL and startup configuration; apply migrations before serving requests.');
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(localizeMessage('API initialization failed. Configure DATABASE_URL and apply migrations before starting the API.', requestLanguage(req.headers['accept-language'])));
  }
}
