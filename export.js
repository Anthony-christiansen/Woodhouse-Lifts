// Woodhouse Lifts — "Download my data" (readiness plan PRIV-01, part 1). One JSON file with every row this account owns.
// Read-only: it only SELECTs, through the signed-in session, so row-level security limits it to this account.
// Each query also filters on the owner column: the exercise library is shared (owner_id null), and the copy
// must hold only what is yours. test/export.check.mjs fails if a table that holds an account's rows is missing here.

// [table, owner column, a unique key to page by (stable order)]
export const EXPORT_TABLES = [
  ['profiles', 'id', 'id'],
  ['mesocycles', 'user_id', 'id'],
  ['workout_days', 'user_id', 'id'],
  ['workout_exercises', 'user_id', 'id'],
  ['sets', 'user_id', 'id'],
  ['set_tombstones', 'user_id', 'row_id'],
  ['muscle_feedback', 'user_id', 'id'],
  ['exercise_feedback', 'user_id', 'id'],
  ['exercises', 'owner_id', 'id'],            // only the exercises you added, not the shared library
  ['exercise_prefs', 'user_id', 'exercise_id'],
  ['templates', 'user_id', 'id'],
  ['cardio_sessions', 'user_id', 'id'],
  ['conditioning_logs', 'user_id', 'id'],
  ['activity_sessions', 'user_id', 'id'],
  ['activity_segments', 'user_id', 'id'],
  ['app_feedback', 'user_id', 'id'],
  ['exercise_removals', 'user_id', 'id'],   // 1.33.0: what Remove took out (copies of your planned rows), for Undo
];
export const PAGE = 1000;   // PostgREST returns at most 1000 rows per request by default

// Everything or nothing: any failed read throws (with the table name), so a partial file is never offered.
export async function collectExport(sb, user, { appVersion = null, now = new Date(), pageSize = PAGE, onTable = null } = {}) {
  if (!user?.id) throw new Error('Not signed in');
  const tables = {};
  for (const [t, own, key] of EXPORT_TABLES) {
    const rows = [];
    for (let from = 0; ; from += pageSize) {
      const r = await sb.from(t).select('*').eq(own, user.id).order(key, { ascending: true }).range(from, from + pageSize - 1);
      if (r.error) { const e = new Error(`Couldn't read ${t}: ${r.error.message || r.error}`); e.table = t; e.cause = r.error; throw e; }
      const got = r.data || [];
      // belt and braces: never put another account's row in the file, whatever the server answered
      if (got.some(x => x[own] !== user.id)) { const e = new Error(`Refused: ${t} returned a row that isn't yours`); e.table = t; throw e; }
      rows.push(...got);
      if (got.length < pageSize) break;
    }
    tables[t] = rows;
    onTable?.(t, rows.length);
  }
  return {
    format: 'woodhouse-lifts-export', format_version: 1,
    exported_at: now.toISOString(), app_version: appVersion,
    account: { id: user.id, email: user.email ?? null, created_at: user.created_at ?? null },
    notes: 'Each table lists your rows exactly as stored in your account. Weights are in lb (the app converts them for display).',
    counts: Object.fromEntries(Object.entries(tables).map(([t, r]) => [t, r.length])),
    tables,
  };
}

export const exportFileName = (now = new Date()) => `woodhouse-lifts-data-${now.toISOString().slice(0, 10)}.json`;
export const totalRows = data => Object.values(data.counts).reduce((a, b) => a + b, 0);

// Hands the file to the browser. Returns the file name.
export function downloadJson(data, name = exportFileName()) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return name;
}
