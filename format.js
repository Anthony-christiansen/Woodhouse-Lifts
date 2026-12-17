// Woodhouse Lifts — small formatting helpers (moved out of app.js in 1.20.1, unchanged). Pure: no state, no I/O.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtNum = n => (Math.round(n * 100) / 100).toString();
export const fmt = n => (n == null ? '–' : Number(n) % 1 ? Number(n).toFixed(1) : String(Number(n)));
export const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
export const dayName = d => d.label || 'Day ' + d.day_index;
export const order = d => d.week * 100 + d.day_index;
export function weekStart(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
export const isoDay = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// ---------- v1.22.5 (audit 2026-12-15 WL-09): dates that tell same-name mesos apart ----------
// A date-only value ("2026-12-03") is a calendar day: built in LOCAL time, so it never shifts a day back west of UTC.
// A timestamp is shown as the local day it happened on.
export const localDay = s => {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
  return isNaN(d) ? null : d;
};
// "Dec 3, 2026" — or "Dec 3" with year: false (only used after a date that already shows the same year)
export const fmtDay = (s, year = true) => { const d = localDay(s); return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }) : null; };
/**
 * The date line for a mesocycle. r = { first, last }: the first and last FINISHED workouts (actual dates).
 * Never projects an end date from the planned weeks (weeks aren't calendar dates — HANDOFF).
 *   trained:      "Started Dec 3, 2026 · Last trained Dec 12"   (first actual workout; else the planned start date)
 *   not started:  "Created Dec 14, 2026 · Not started"          (+ " · Planned start Dec 20, 2026" when one was set)
 *   nothing:      "No dates recorded"
 */
export function mesoDates(m, r = {}) {
  const first = r.first || null, last = r.last || null;
  if (!first && !last) {
    const made = fmtDay(m?.created_at), plan = fmtDay(m?.started_on);
    if (!made && !plan) return 'No dates recorded';
    return [made ? `Created ${made}` : null, 'Not started', plan && m?.status === 'planned' ? `Planned start ${plan}` : null].filter(Boolean).join(' · ');
  }
  const start = first || m?.started_on, s = localDay(start), l = localDay(last);
  const parts = [`Started ${fmtDay(start)}`];
  if (l && !(s && l.toDateString() === s.toDateString())) parts.push(`Last trained ${fmtDay(last, !s || l.getFullYear() !== s.getFullYear())}`);
  return parts.join(' · ');
}
/** Order inside a status group: newest start first; ties (imported mesos share created_at) by latest training, then id. */
export const mesoOrder = (ranges = {}) => (a, b) => {
  const k = m => [localDay(ranges[m.id]?.first || m.started_on || m.created_at)?.getTime() || 0, localDay(ranges[m.id]?.last)?.getTime() || 0, localDay(m.created_at)?.getTime() || 0];
  const x = k(a), y = k(b);
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || String(b.id).localeCompare(String(a.id));
};
