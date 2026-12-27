import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

test('agent guard blocks secrets and direct pushes to live branches', () => {
  execFileSync(process.execPath, ['.claude/hooks/guard.test.mjs'], { stdio: 'pipe' });
});
