// 1.28.0 (readiness plan O2, ONB-01/02): first-run setup and preferences that follow the account. Run: node test/setup.test.mjs
//   - the engine never reaches the setup screen or account-prefs.js (display and storage only);
//   - hydrateFromAccount fills only what this phone is missing, never overwrites it, and ignores bad values;
//   - saveToAccount sends only the three known keys, validated;
//   - one question per field: setup writes only settings the app already has (profile equipment, sore spots through
//     the same toggleArea Settings uses, and experience / session length / detail in the account), with the same
//     equipment list as Settings.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { SYNCED, hydrateFromAccount, saveToAccount } from '../account-prefs.js';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const reach = (start, seen = new Set()) => {
  if (seen.has(start)) return seen; seen.add(start);
  for (const m of read(start).matchAll(/^\s*import\b[^'"]*['"](\.{1,2}\/[^'"?]+)/gm)) {
    const next = new URL(m[1], new URL(start, root)).pathname.slice(new URL(root).pathname.length);
    if (existsSync(new URL(next, root))) reach(next, seen);
  }
  return seen;
};
for (const e of ['logic.js', 'hybrid.js', 'activity.js']) {
  const mods = reach(e);
  for (const bad of ['account-prefs.js', 'screens/setup.js', 'detail.js']) assert.ok(!mods.has(bad), `${e} must not reach ${bad}`);
}

// hydrate: fills missing only
const mem = init => { const m = new Map(Object.entries(init)); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), m }; };
const sess = md => ({ user: { id: 'u', user_metadata: md } });
let s = mem({});
assert.deepEqual(hydrateFromAccount(sess({ experience: 'some', session_minutes: 90, effort_mode: 'main1', display_name: 'A' }), s).sort(), ['wl_effort_mode', 'wl_experience', 'wl_session_minutes']);
assert.equal(s.getItem('wl_experience'), 'some'); assert.equal(s.getItem('wl_session_minutes'), '90'); assert.equal(s.getItem('wl_effort_mode'), 'main1');
s = mem({ wl_session_minutes: '60', wl_experience: 'new' });
assert.deepEqual(hydrateFromAccount(sess({ experience: 'experienced', session_minutes: 120 }), s), [], 'this phone keeps its own values');
assert.equal(s.getItem('wl_session_minutes'), '60'); assert.equal(s.getItem('wl_experience'), 'new');
s = mem({});
assert.deepEqual(hydrateFromAccount(sess({ experience: 'guru', session_minutes: 9999, effort_mode: '<b>x</b>' }), s), [], 'bad values ignored');
assert.deepEqual(hydrateFromAccount(null, s), []); assert.deepEqual(hydrateFromAccount(sess(undefined), s), []);
const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
assert.deepEqual(hydrateFromAccount(sess({ experience: 'some' }), throwing), [], 'storage blocked: no crash');

// save: only known keys, validated, one call
const calls = []; const fake = (error = null) => ({ auth: { updateUser: async a => { calls.push(a); return { data: { user: { id: 'u', user_metadata: a.data } }, error }; } } });
await saveToAccount(fake(), { wl_experience: 'new', wl_session_minutes: '45', wl_theme: 'dark', display_name: 'x' });
assert.deepEqual(calls.pop(), { data: { experience: 'new', session_minutes: 45 } });
assert.equal(await saveToAccount(fake(), { wl_experience: 'guru' }), null); assert.equal(calls.length, 0, 'nothing valid → no call');
await assert.rejects(saveToAccount(fake({ message: 'offline' }), { wl_effort_mode: 'standard' }), e => e.message === 'offline');
assert.deepEqual(Object.values(SYNCED).sort(), ['effort_mode', 'experience', 'session_minutes']);

// one question per field
const setup = read('screens/setup.js');
const tables = [...setup.matchAll(/\.from\('([a-z_]+)'\)\.(\w+)\(([^)]*)\)/g)].map(m => [m[1], m[2], m[3].trim()]);
assert.deepEqual(tables, [['profiles', 'update', '{ equipment }']], 'setup writes only the profile equipment directly');
assert.match(setup, /import \{[^}]*\bEQUIPMENT\b[^}]*\btoggleArea\b[^}]*\} from '\.\/library\.js/, 'same equipment list and sore-spot save as Settings');
const meta = [...setup.matchAll(/updateUser\(\{ data: \{([^}]*)\}/g)].map(m => m[1].split(',').map(x => x.split(':')[0].trim()).sort());
assert.deepEqual(meta, [['detail', 'experience', 'session_minutes']], 'setup saves only experience, session length and detail to the account');
assert.doesNotMatch(setup, /\.rpc\(|\.insert\(|\.delete\(|\.upsert\(/, 'setup creates nothing: the plan is made by the builder');
assert.match(read('screens/library.js'), /\$\$\('input\[name=eq\]:checked'\)[\s\S]{0,200}equipment: picked\.length === EQUIPMENT\.length \? null : picked/, 'Settings saves equipment the same way (all = null)');
assert.match(setup, /equipment = A\.equipment\.length === EQUIPMENT\.length \? null : A\.equipment/, 'setup saves all = null too');

console.log('SETUP TESTS PASSED: engine untouched; account prefs fill gaps only; setup writes only existing settings');
