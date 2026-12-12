import { execFile } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const serverDirectory = fileURLToPath(new URL('../server/', import.meta.url));
let setupPromise;

async function setup() {
  process.env.DATABASE_URL ||= 'file:/tmp/demo.db';
  process.env.UPLOADS_DIR ||= '/tmp/uploads';

  const { validateStartupConfig } = await import('../server/src/lib/security.js');
  validateStartupConfig();

  const options = { cwd: serverDirectory, env: process.env, timeout: 20000 };
  const prismaCli = fileURLToPath(new URL('../server/node_modules/prisma/build/index.js', import.meta.url));
  await run(process.execPath, [prismaCli, 'migrate', 'deploy'], options);
  await run(process.execPath, [fileURLToPath(new URL('../server/prisma/seed.js', import.meta.url))], options);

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
  } catch (error) {
    console.error('Demo initialization failed:', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Demo initialization failed.');
  }
}
