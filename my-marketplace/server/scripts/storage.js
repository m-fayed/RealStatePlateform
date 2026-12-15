import process from 'node:process';

console.error("Backup/restore commands are disabled for PostgreSQL. Use your hosting provider's database backups (e.g. Neon). These commands no longer copy uploads; back up and restore the entire uploads directory separately, including private files and metadata, with application writers stopped.");
process.exitCode = 1;
