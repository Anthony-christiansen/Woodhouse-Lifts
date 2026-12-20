// Woodhouse Lifts — training preferences that follow the account to another phone (1.26.0, readiness plan ONB-01).
// Experience, session length and effort mode used to live only on the phone (localStorage), so a second phone fell
// back to defaults. They are now also saved in the account's auth user metadata (beside the name and detail level).
// The phone's own value is never overwritten: the account copy only fills a value this phone doesn't have yet.
// No database table or column; the training engine never reads this module (test/detail.test.mjs guards it).
export const SYNCED = { wl_experience: 'experience', wl_session_minutes: 'session_minutes', wl_effort_mode: 'effort_mode' };
const ok = (k, v) => k === 'wl_session_minutes' ? Number.isFinite(+v) && +v >= 30 && +v <= 180
  : k === 'wl_experience' ? ['new', 'some', 'experienced'].includes(v) : typeof v === 'string' && /^[a-z0-9_]{1,24}$/.test(v);

// Fills this phone's missing values from the account. Returns the keys it filled.
export function hydrateFromAccount(sess, store = globalThis.localStorage) {
  const m = sess?.user?.user_metadata || {}, filled = [];
  for (const [k, mk] of Object.entries(SYNCED)) {
    try { if (m[mk] != null && store.getItem(k) == null && ok(k, String(m[mk]))) { store.setItem(k, String(m[mk])); filled.push(k); } } catch {}
  }
  return filled;
}

// The account copy of { localStorage key: value }. Throws on failure (callers decide what to say).
export async function saveToAccount(sb, values) {
  const data = {};
  for (const [k, v] of Object.entries(values)) if (SYNCED[k] && v != null && ok(k, String(v))) data[SYNCED[k]] = k === 'wl_session_minutes' ? +v : String(v);
  if (!Object.keys(data).length) return null;
  const { data: r, error } = await sb.auth.updateUser({ data });
  if (error) throw error;
  return r?.user || null;
}

// For the builder's own taps: save quietly; this phone already has the value, so a failure costs nothing now.
export const syncQuietly = (sb, values) => saveToAccount(sb, values).catch(() => null);
