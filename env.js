// Woodhouse Lifts — which backend this copy of the app talks to (1.23.4, readiness plan: separate staging).
// Chosen from the page's own address, never from a setting a user could change. No imports, so it runs first.
//   production: the real site, and localhost (development and the test suite, exactly as before 1.23.4);
//   staging:    the staging site only, and only once its project is filled in below;
//   anything else (an unknown copy of the app, a typo'd domain): the app refuses to start, so it can never send a
//   sign-in or a set to the wrong database.
// The publishable keys are public by design (row-level security protects the data). Never put a service key here.
const PROD = {
  name: 'production',
  supabaseUrl: 'https://dnknmtzcmmdepwheagmq.supabase.co',
  supabaseKey: 'sb_publishable_UANLQGHztac0fMLcBeUg4g_sFeKc88g',
  siteUrl: 'https://anthony-christiansen.github.io/Woodhouse-Lifts/',
};
// Filled in when the owner approves and creates the staging project (docs/STAGING.md). Empty = staging refuses to start.
const STAGING = {
  name: 'staging',
  hosts: [],          // e.g. the staging site's host name, exactly
  supabaseUrl: '',
  supabaseKey: '',
  siteUrl: '',
};

export function pickEnv(loc) {
  const host = String(loc?.hostname || '').toLowerCase();
  const path = String(loc?.pathname || '/');
  if (host === 'anthony-christiansen.github.io' && /^\/Woodhouse-Lifts(\/|$)/.test(path)) return { ok: true, ...PROD };
  if (host === 'localhost' || host === '127.0.0.1') return { ok: true, ...PROD, local: true };
  if (STAGING.hosts.includes(host)) {
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(STAGING.supabaseUrl) || !STAGING.supabaseKey || !STAGING.siteUrl || STAGING.supabaseUrl === PROD.supabaseUrl)
      return { ok: false, reason: 'This test copy of Woodhouse Lifts isn’t set up yet.' };
    return { ok: true, ...STAGING, test: true };
  }
  return { ok: false, reason: 'This address isn’t a Woodhouse Lifts site, so the app won’t start here.' };
}

export const ENV = pickEnv(globalThis.location);

if (!ENV.ok && globalThis.document) {
  // Say so plainly, then stop loading the app (a module that throws stops every module that imports it).
  const el = document.getElementById('app') || document.body;
  el.innerHTML = '';
  const box = document.createElement('div'); box.className = 'card warn'; box.setAttribute('role', 'alert');
  const b = document.createElement('b'); b.textContent = 'Woodhouse Lifts can’t start here';
  const p = document.createElement('p'); p.textContent = ENV.reason + ' Use the official address.';
  box.append(b, p); el.append(box);
}
if (!ENV.ok) throw new Error('Woodhouse Lifts: unknown site address; not starting');
