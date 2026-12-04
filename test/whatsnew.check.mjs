// v1.21.19: the "What's new" card needs an entry for the version being released, in plain words, newest first.
import { readFileSync } from 'node:fs';
import { NOTES, SEEN_BEFORE_CARD } from '../whatsnew.js';
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const V = app.match(/APP_VERSION = '([\d.]+)'/)[1];
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const bad = [];
if (!NOTES.some(n => n.v === V)) bad.push(`no What's new entry for APP_VERSION ${V} — add one to whatsnew.js (plain words for the person lifting)`);
NOTES.forEach((n, i) => {
  if (i && cmp(NOTES[i - 1].v, n.v) <= 0) bad.push(`not newest first at ${n.v}`);
  if (!n.title || !n.items?.length) bad.push(`${n.v}: needs a title and at least one item`);
  if (cmp(n.v, V) > 0) bad.push(`${n.v} is newer than APP_VERSION ${V}`);
  for (const t of [n.title, ...n.items]) if (/\.js\b|\.py\b|PR #|\be2e\b|PGlite|\bF0\d\b|audit/i.test(t)) bad.push(`${n.v}: developer words in "${t.slice(0, 60)}"`);
  for (const t of n.items) if (/<(?!\/?b>)/.test(t)) bad.push(`${n.v}: only <b> is allowed in items`);
});
if (cmp(SEEN_BEFORE_CARD, V) >= 0) bad.push('SEEN_BEFORE_CARD must be older than APP_VERSION');
if (bad.length) { console.error(bad.join('\n')); console.error('WHATSNEW CHECK FAILED'); process.exit(1); }
console.log(`WHATSNEW CHECK PASSED (${NOTES.length} versions, current ${V})`);
