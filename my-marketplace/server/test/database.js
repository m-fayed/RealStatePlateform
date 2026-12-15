import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { mock } from 'node:test';

export function requireTestDatabaseUrl() {
  const value = process.env.TEST_DATABASE_URL;
  if (!value) throw new Error('TEST_DATABASE_URL is required; tests require a disposable PostgreSQL database and never use the application database.');
  let url;
  try { url = new URL(value); } catch { /* Never include connection values in errors. */ }
  if (!url || !['postgresql:', 'postgres:'].includes(url.protocol) || !url.hostname) {
    throw new Error('TEST_DATABASE_URL must be a disposable PostgreSQL connection URL.');
  }
  return url;
}

// Validate at import time, including files whose tests do not query the database.
requireTestDatabaseUrl();

export async function createTestDatabase({ inject = true } = {}) {
  const url = requireTestDatabaseUrl();
  const schema = 'aqari_test_' + randomUUID().replaceAll('-', '');
  url.searchParams.set('schema', schema);
  url.searchParams.set('options', '-c search_path=' + schema + ',public');
  const prisma = new PrismaClient({ datasourceUrl: url.toString(), log: [] });
  let created = false;
  const cleanup = async () => {
    try { if (created) await prisma.$executeRawUnsafe('DROP SCHEMA "' + schema + '" CASCADE'); }
    finally { await prisma.$disconnect(); }
  };
  try {
    await prisma.$executeRawUnsafe('CREATE SCHEMA "' + schema + '"');
    created = true;
    const migrations = new URL('../prisma/migrations/', import.meta.url);
    for (const entry of (await readdir(migrations, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
      const sql = await readFile(new URL(entry.name + '/migration.sql', migrations), 'utf8');
      // The generated baseline contains simple DDL only. Never create/use public
      // in tests: Prisma routes all unqualified tables to this random schema.
      for (const statement of sql.split(';').map((part) => part.replace(/--[^\n]*/g, '').trim()).filter(Boolean)) {
        if (/^CREATE SCHEMA IF NOT EXISTS "public"$/.test(statement)) continue;
        await prisma.$executeRawUnsafe(statement);
      }
    }
    if (inject) mock.module(new URL('../src/lib/prisma.js', import.meta.url).href, { defaultExport: prisma });
    return { prisma, cleanup, url: url.toString() };
  } catch (error) {
    await cleanup();
    // Deliberately omit the original Prisma error: it may include credentials.
    // eslint-disable-next-line preserve-caught-error
    throw new Error('PostgreSQL test setup failed (' + (error.code || error.name) + '); check TEST_DATABASE_URL connectivity and schema permissions.');
  }
}
