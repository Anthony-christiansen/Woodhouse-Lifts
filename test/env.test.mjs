// 1.23.4: env.js picks the backend from the page's address and refuses unknown addresses. Run: node test/env.test.mjs
//   - the real site → production; localhost NEVER production: only an explicit test project, else refused;
//   - unknown and look-alike addresses refused; a test configuration is honoured only on localhost;
//   - staging stays empty until the owner creates the project; no service key anywhere.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.location = { hostname: 'anthony-christiansen.github.io', pathname: '/Woodhouse-Lifts/', protocol: 'https:', host: 'anthony-christiansen.github.io' };
const { pickEnv, startEnv } = await import('../env.js');
const PROD_URL = 'https://dnknmtzcmmdepwheagmq.supabase.co';
const TEST = { supabaseUrl: 'https://localtest000.supabase.co', supabaseKey: 'sb_publishable_LOCALTEST' };

const E = startEnv();
assert.equal(E.ok, true); assert.equal(E.name, 'production'); assert.equal(E.supabaseUrl, PROD_URL);
assert.equal(E.siteUrl, 'https://anthony-christiansen.github.io/Woodhouse-Lifts/', 'email links still go to the real site');

const at = (hostname, pathname = '/', t = null) => pickEnv({ hostname, pathname, protocol: 'http:', host: hostname + ':8000' }, t);
// the real site, any page of it — and a test configuration there is ignored
for (const p of ['/Woodhouse-Lifts/', '/Woodhouse-Lifts', '/Woodhouse-Lifts/index.html']) assert.equal(at('anthony-christiansen.github.io', p).name, 'production', p);
assert.equal(at('anthony-christiansen.github.io', '/Woodhouse-Lifts/', TEST).supabaseUrl, PROD_URL, 'the real site ignores any test configuration');
assert.equal(at('Anthony-Christiansen.GitHub.io', '/Woodhouse-Lifts/').name, 'production', 'host names are case-insensitive');

// localhost: never production
for (const h of ['localhost', '127.0.0.1']) {
  const none = at(h);
  assert.equal(none.ok, false, `${h} without a test configuration refuses`);
  assert.match(none.reason, /test database/);
  assert.equal(none.supabaseUrl, undefined);
  const t = at(h, '/', TEST);
  assert.equal(t.ok, true); assert.equal(t.supabaseUrl, TEST.supabaseUrl); assert.equal(t.local, true);
  assert.equal(t.siteUrl, `http://${h}:8000/`, 'email links point back at this computer, not the real site');
  assert.equal(at(h, '/', { supabaseUrl: PROD_URL, supabaseKey: 'x' }).ok, false, 'production as the "test" project is refused');
  assert.equal(at(h, '/', { supabaseUrl: TEST.supabaseUrl, supabaseKey: 'sb_publishable_UANLQGHztac0fMLcBeUg4g_sFeKc88g' }).ok, false, 'the production key is refused');
  assert.equal(at(h, '/', { supabaseUrl: 'https://evil.example.com', supabaseKey: 'k' }).ok, false, 'only a Supabase project or a local Supabase');
  assert.equal(at(h, '/', { supabaseUrl: 'http://127.0.0.1:54321', supabaseKey: 'k' }).ok, true, 'a local Supabase on this computer is fine');
  assert.equal(at(h, '/', { supabaseUrl: TEST.supabaseUrl, supabaseKey: '' }).ok, false, 'a key is required');
}
// refused: other repositories on the same host, look-alike hosts, empty — with or without a test configuration
for (const [h, p] of [['anthony-christiansen.github.io', '/Other-App/'], ['anthony-christiansen.github.io', '/Woodhouse-Lifts-copy/'],
  ['evil.example.com', '/Woodhouse-Lifts/'], ['anthony-christiansen.github.io.example.com', '/Woodhouse-Lifts/'], ['localhost.example.com', '/'], ['', '/']]) {
  for (const t of [null, TEST]) {
    const e = at(h, p, t);
    assert.equal(e.ok, false, `${h}${p} must not start`);
    assert.equal(e.supabaseUrl, undefined, `${h}${p} gets no database address`);
  }
}
assert.equal(pickEnv(undefined).ok, false, 'no address at all: refuse');

// staging is not configured yet: no host is treated as staging, and nothing resolves to it
const src = readFileSync(new URL('../env.js', import.meta.url), 'utf8');
const staging = src.match(/const STAGING = \{[\s\S]*?\n\};/)[0];
assert.match(staging, /hosts: \[\]/, 'staging hosts stay empty until the owner creates the staging project');
assert.doesNotMatch(staging, /dnknmtzcmmdepwheagmq/, 'staging must never point at the production project');
assert.doesNotMatch(src, /service_role|sb_secret_/i, 'no service key in the app');
// the suite's mock declares the explicit test project (and it isn't production)
const mock = readFileSync(new URL('./e2e/mock-supabase.js', import.meta.url), 'utf8');
assert.match(mock, /globalThis\.__WL_TEST_ENV = \{ supabaseUrl: 'https:\/\/localtest000\.supabase\.co'/);

// starting at an unknown address throws (stops every module that imports net.js)
globalThis.location = { hostname: 'evil.example.com', pathname: '/' };
const fresh = await import('../env.js?unknown');
assert.throws(() => fresh.startEnv(), /not starting/);
// and at localhost with no test configuration
globalThis.location = { hostname: 'localhost', pathname: '/', protocol: 'http:', host: 'localhost:8000' };
const local = await import('../env.js?local');
assert.throws(() => local.startEnv(), /not starting/);

console.log('ENV TESTS PASSED: real site → production; localhost → an explicit test project only (never production); unknown or look-alike addresses refused; staging empty until created');
