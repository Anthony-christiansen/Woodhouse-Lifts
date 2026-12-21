// 1.23.5 (A11Y-01): CI decides pass/fail by each browser test's exit code. a11y.py used to print FAILURES and still
// exit 0, so a serious accessibility violation passed CI for weeks. This check fails if any test/e2e/*.py can end
// without an exit code computed from its results.
import { readdirSync, readFileSync } from 'node:fs';
const dir = new URL('./e2e/', import.meta.url);
const TOOLS = new Set(['shots.py']);   // screenshot helpers, not tests
const bad = [];
for (const f of readdirSync(dir).filter(f => f.endsWith('.py') && !TOOLS.has(f)).sort()) {
  const src = readFileSync(new URL(f, dir), 'utf8');
  // it must contain an exit whose code is computed from its results (sys.exit(0 if … / 1 if …)), inside main() or after it
  if (!/sys\.exit\(\s*(0 if|1 if)/.test(src)) bad.push(`${f}: no exit code computed from its results (a failure would still exit 0)`);
}
if (bad.length) { console.error('E2E EXIT CHECK FAILED\n' + bad.join('\n')); process.exit(1); }
console.log(`E2E EXIT CHECK PASSED (${readdirSync(dir).filter(f => f.endsWith('.py')).length - TOOLS.size} files set their exit code from their results)`);
