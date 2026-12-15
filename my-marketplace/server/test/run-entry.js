import { PrismaClient } from '@prisma/client';
import { mock } from 'node:test';
import { requireTestDatabaseUrl } from './database.js';

// Child processes (including the unchanged seed) receive only a test client.
const prisma = new PrismaClient({ datasourceUrl: requireTestDatabaseUrl().toString(), log: [] });
mock.module(new URL('../src/lib/prisma.js', import.meta.url).href, { defaultExport: prisma });
await import(new URL(process.argv[2], import.meta.url));
