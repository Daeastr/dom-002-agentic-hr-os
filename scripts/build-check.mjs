import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { openSqliteRepository } from '../src/storage/sqlite-store.mjs';

function walkMjs(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkMjs(full));
    else if (e.name.endsWith('.mjs')) out.push(full);
  }
  return out;
}

const files = [...walkMjs('src'), ...walkMjs('scripts')];
for (const f of files) {
  execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dom002-build-'));
try {
  const repo = openSqliteRepository({ dbPath: path.join(tmp, 'dryrun.sqlite') });
  const check = repo.checkIntegrity();
  repo.close();
  if (!check.ok) throw new Error(`SQLite integrity check failed: ${JSON.stringify(check)}`);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(JSON.stringify({ event: 'build_verified', checkedFiles: files.length, migrationDryRun: 'ok' }));
