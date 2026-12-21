// Woodhouse Lifts — plain-language server errors (owner, 2026-12-21: "replace user-facing technical errors with clear
// language without hiding actionable diagnostic details from developer logs"). Pure: no state, no I/O.
//   plainError(err, what) → one sentence a lifter can act on. Messages our own database functions raise on purpose
//   (plain sentences, e.g. "This meso changed since you opened it — nothing was changed") pass through unchanged;
//   anything technical (constraint names, "violates", SQL, JWT, schema cache…) is replaced.
//   techDetail(err) → "code · message" for the console and the "Technical detail" line in Settings → Sync problems.
const TECH = /violat|constraint|relation |column |syntax|function|schema|jwt|token|permission denied|row-level|duplicate key|null value|invalid input|out of range for|pgrst|unexpected|[a-z]+_[a-z_]+|%|\bsql\b|\bpostgres|\buuid\b|\bdeadlock|could not|cannot cast|operator/i;
const OWN = new Set(['22023', '40001', 'P0002', '28000']);   // codes our own functions raise with a written sentence
export const isNetErr = e => (typeof navigator !== 'undefined' && navigator.onLine === false) || /failed to fetch|network|load failed|timeout|fetch/i.test(e?.message || '');
export function plainError(e, what = '') { const s = plainCore(e, what); return what ? s : s.charAt(0).toUpperCase() + s.slice(1); }
function plainCore(e, what) {
  const code = String(e?.code || ''), msg = String(e?.message || e || '').trim();
  const pre = what ? `${what}: ` : '';
  if (typeof console !== 'undefined' && e) console.error('[server]', techDetail(e) || e);   // full detail stays in the developer log
  if (isNetErr(e)) return `${pre}no signal — try again when you’re back online.`;
  if (OWN.has(code) && msg && !TECH.test(msg) && msg.length <= 200) return pre + msg.replace(/([^.!?])$/, '$1.');
  if (code === '40001' || /changed since|another device/i.test(msg)) return `${pre}this changed on another device or tab — have another look and try again.`;
  if (code === '28000' || code === 'PGRST301' || /jwt|expired|not signed in/i.test(msg)) return `${pre}your sign-in expired — sign out and back in, then try again.`;
  if (code === '42501' || /row-level security|permission denied/i.test(msg)) return `${pre}your account isn’t allowed to change that. Signing out and back in usually fixes it.`;
  if (code === '42883' || code === 'PGRST202' || code === '42P01' || code === '42703' || /schema cache|could not find the function|does not exist/i.test(msg)) return `${pre}this needs a small database update first — ask the app owner.`;
  if (code === '23505' || /duplicate key/i.test(msg)) return `${pre}that already exists.`;
  if (code === '23503' || /foreign key/i.test(msg)) return `${pre}that item no longer exists — it may have been removed on another phone.`;
  if (code === '23502') return `${pre}something required was missing, so it wasn’t saved.`;
  if (code === '23514' || code.startsWith('22') || /check constraint|out of range|invalid input/i.test(msg)) return `${pre}the server didn’t accept one of the numbers — check them and try again.`;
  if (code === 'P0002' || code === 'PGRST116') return `${pre}that item wasn’t found — it may have been removed on another phone.`;
  return `${pre}something went wrong on the server — try again in a moment.`;
}
export const techDetail = e => [e?.code, e?.message || (typeof e === 'string' ? e : ''), e?.details, e?.hint].filter(Boolean).join(' · ');
