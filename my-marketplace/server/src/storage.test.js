import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createTestDatabase, requireTestDatabaseUrl } from '../test/database.js';
import { SERVER_DIR, storagePaths, warnStorage } from './lib/storage.js';

test('backup and restore refuse PostgreSQL and leave uploads untouched', async (t) => {
  const database = await createTestDatabase({ inject: false });
  t.after(() => database.cleanup());
  const root = await mkdtemp(path.join(tmpdir(), 'marketplace-storage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const uploads = path.join(root, 'uploads');
  await mkdir(uploads);
  await writeFile(path.join(uploads, 'private-document'), 'private bytes');
  for (const operation of ['backup', 'restore']) {
    const result = spawnSync(process.execPath, ['scripts/storage.js', operation, path.join(root, 'snapshot'), '--offline'], {
      cwd: SERVER_DIR, env: { ...process.env, UPLOADS_DIR: uploads }, encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /disabled for PostgreSQL/);
    assert.match(result.stderr, /hosting provider.*Neon/);
    assert.match(result.stderr, /no longer copy uploads/);
    assert.equal(await readFile(path.join(uploads, 'private-document'), 'utf8'), 'private bytes');
    assert.deepEqual(await readdir(root), ['uploads']);
  }
});

test('PostgreSQL storage configuration warns only about ephemeral uploads', () => {
  const env = { DATABASE_URL: requireTestDatabaseUrl().toString(), UPLOADS_DIR: path.join(tmpdir(), 'uploads') };
  assert.deepEqual(storagePaths(env), { uploads: env.UPLOADS_DIR });
  const warnings = [];
  warnStorage(env, (message) => warnings.push(message));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /uploads.*durable/);
  assert.equal(warnings[0].includes(env.DATABASE_URL), false);
  assert.throws(() => storagePaths({}), /PostgreSQL connection URL/);
});
