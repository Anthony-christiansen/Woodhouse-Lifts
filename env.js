// Woodhouse Lifts — which backend this copy of the app talks to (1.23.4, readiness plan: separate staging).
// Chosen from the page's own address, never from a setting a user could change.
//   production: the real site only;
//   staging:    the staging site only, and only once its project is filled in below;
//   localhost:  NEVER production. A copy on this computer needs an explicit test configuration: the test suite's
//               mock client declares a fake test project (globalThis.__WL_TEST_ENV, honoured only on localhost),
//               otherwise the staging project once it is configured; with neither, it refuses to start;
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

const STAGING_READY = () => /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(STAGING.supabaseUrl) && !!STAGING.supabaseKey && !!STAGING.siteUrl && STAGING.supabaseUrl !== PROD.supabaseUrl;
// An explicit local test project: any https Supabase project, or a local Supabase on this computer; never production.
const TEST_OK = t => !!t && typeof t.supabaseKey === 'string' && t.supabaseKey.length > 0 && t.supabaseUrl !== PROD.supabaseUrl &&
  (/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(t.supabaseUrl) || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(t.supabaseUrl)) && t.supabaseKey !== PROD.supabaseKey;

export function pickEnv(loc, testEnv = null) {
  const host = String(loc?.hostname || '').toLowerCase();
  const path = String(loc?.pathname || '/');
  if (host === 'anthony-christiansen.github.io' && /^\/Woodhouse-Lifts(\/|$)/.test(path)) return { ok: true, ...PROD };
  if (host === 'localhost' || host === '127.0.0.1') {
    const site = `${loc.protocol || 'http:'}//${loc.host || host}${path.replace(/[^/]*$/, '')}`;
    if (testEnv) return TEST_OK(testEnv) ? { ok: true, name: 'local test', supabaseUrl: testEnv.supabaseUrl, supabaseKey: testEnv.supabaseKey, siteUrl: site, local: true }
      : { ok: false, reason: 'The test configuration on this computer isn’t valid (it must not be the real database).' };
    if (STAGING_READY()) return { ok: true, ...STAGING, siteUrl: site, local: true, test: true };
    return { ok: false, reason: 'A copy on this computer only uses a test database, and none is set up (see docs/STAGING.md).' };
  }
  if (STAGING.hosts.includes(host)) {
    if (!STAGING_READY()) return { ok: false, reason: 'This test copy of Woodhouse Lifts isn’t set up yet.' };
    return { ok: true, ...STAGING, test: true };
  }
  return { ok: false, reason: 'This address isn’t a Woodhouse Lifts site, so the app won’t start here.' };
}

// Decided when the database client is created (net.js), not when this file loads, so a test suite's mock client
// (loaded first) can declare its fake project. ENV is a live binding: read it after startEnv() has run.
export let ENV = null;
export function startEnv() {
  if (ENV) return ENV;
  ENV = pickEnv(globalThis.location, globalThis.__WL_TEST_ENV || null);
  if (!ENV.ok) stop(ENV.reason);
  return ENV;
}
function stop(reason) {
  if (globalThis.document) {
  // Say so plainly, then stop loading the app (a module that throws stops every module that imports it).
    const el = document.getElementById('app') || document.body;
    el.innerHTML = '';
    const box = document.createElement('div'); box.className = 'card warn'; box.setAttribute('role', 'alert');
    const b = document.createElement('b'); b.textContent = 'Woodhouse Lifts can’t start here';
    const p = document.createElement('p'); p.textContent = reason + ' Use the official address.';
    box.append(b, p); el.append(box);
  }
  throw new Error('Woodhouse Lifts: unknown site address; not starting');
}
