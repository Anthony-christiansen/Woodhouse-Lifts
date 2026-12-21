// 1.27.0 (readiness plan O1): the detail level is display only. Run: node test/detail.test.mjs
//   - the training engine never reads it: no engine module imports detail.js or user metadata, directly or through
//     anything it imports;
//   - missing or unknown values mean Balanced (existing accounts see what they saw before).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { DETAIL_LEVELS, DEFAULT_DETAIL, detailOf } from '../detail.js';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
// every module an engine module can reach through its imports
const reach = (start, seen = new Set()) => {
  if (seen.has(start)) return seen; seen.add(start);
  for (const m of read(start).matchAll(/^\s*import\b[^'"]*['"](\.{1,2}\/[^'"?]+)/gm)) {
    const next = new URL(m[1], new URL(start, root)).pathname.slice(new URL(root).pathname.length);
    if (existsSync(new URL(next, root))) reach(next, seen);
  }
  return seen;
};
const ENGINE = ['logic.js', 'hybrid.js', 'activity.js'];
for (const e of ENGINE) {
  const mods = reach(e);
  assert.ok(!mods.has('detail.js'), `${e} must not reach detail.js (reaches: ${[...mods].join(', ')})`);
  for (const m of mods) {
    const src = read(m);
    assert.doesNotMatch(src, /user_metadata|detailOf|DETAIL_LEVELS|dataset\.detail/, `${m} (reached from ${e}) must not read the detail level`);
  }
}
// the engine's own exported functions take no detail argument: their source never mentions the word as a parameter
assert.doesNotMatch(read('logic.js'), /\(\s*[^)]*\bdetail\b[^)]*\)\s*(=>|\{)/, 'logic.js functions take no detail parameter');

// defaults
assert.deepEqual(DETAIL_LEVELS, ['guided', 'balanced', 'detailed']);
assert.equal(DEFAULT_DETAIL, 'balanced');
for (const s of [null, {}, { user: {} }, { user: { user_metadata: {} } }, { user: { user_metadata: { detail: 'expert' } } }, { user: { user_metadata: { detail: 1 } } }])
  assert.equal(detailOf(s), 'balanced', JSON.stringify(s));
for (const v of DETAIL_LEVELS) assert.equal(detailOf({ user: { user_metadata: { detail: v, display_name: 'A' } } }), v);

console.log('DETAIL TESTS PASSED: engine modules (and everything they import) never read the detail level; missing/unknown → Balanced');
