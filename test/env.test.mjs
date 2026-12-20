// 1.23.4: env.js picks the backend from the page's address and refuses unknown addresses. Run: node test/env.test.mjs
import assert from 'node:assert/strict';

// env.js runs pickEnv(location) when imported and throws on an unknown address, so give it the real one first.
globalThis.location = { hostname: 'anthony-christiansen.github.io', pathname: '/Woodhouse-Lifts/' };
const { pickEnv, ENV } = await import('../env.js');
const PROD_URL = 'https://dnknmtzcmmdepwheagmq.supabase.co';

assert.equal(ENV.ok, true); assert.equal(ENV.name, 'production'); assert.equal(ENV.supabaseUrl, PROD_URL);
assert.equal(ENV.siteUrl, 'https://anthony-christiansen.github.io/Woodhouse-Lifts/', 'email links still go to the real site');

const at = (hostname, pathname = '/') => pickEnv({ hostname, pathname });
// the real site, any page of it
for (const p of ['/Woodhouse-Lifts/', '/Woodhouse-Lifts', '/Woodhouse-Lifts/index.html']) assert.equal(at('anthony-christiansen.github.io', p).name, 'production', p);
assert.equal(at('Anthony-Christiansen.GitHub.io', '/Woodhouse-Lifts/').name, 'production', 'host names are case-insensitive');
// development and the test suite: unchanged (production values; e2e tests mock the client)
assert.equal(at('localhost').name, 'production'); assert.equal(at('127.0.0.1').local, true);
// refused: other repositories on the same host, look-alike hosts, empty
for (const [h, p] of [['anthony-christiansen.github.io', '/Other-App/'], ['anthony-christiansen.github.io', '/Woodhouse-Lifts-copy/'],
  ['evil.example.com', '/Woodhouse-Lifts/'], ['anthony-christiansen.github.io.example.com', '/Woodhouse-Lifts/'], ['', '/']]) {
  const e = at(h, p);
  assert.equal(e.ok, false, `${h}${p} must not start`);
  assert.equal(e.supabaseUrl, undefined, `${h}${p} gets no database address`);
}
assert.equal(pickEnv(undefined).ok, false, 'no address at all: refuse');

// staging is not configured yet: no host is treated as staging, and nothing resolves to it
const src = (await import('node:fs')).readFileSync(new URL('../env.js', import.meta.url), 'utf8');
const staging = src.match(/const STAGING = \{[\s\S]*?\n\};/)[0];
assert.match(staging, /hosts: \[\]/, 'staging hosts stay empty until the owner approves creating the staging project');
assert.doesNotMatch(staging, /dnknmtzcmmdepwheagmq/, 'staging must never point at the production project');
assert.doesNotMatch(src, /service_role|sb_secret_/i, 'no service key in the app');

// importing env.js at an unknown address throws (stops every module that imports it)
globalThis.location = { hostname: 'evil.example.com', pathname: '/' };
await assert.rejects(import('../env.js?unknown'), /not starting/);

console.log('ENV TESTS PASSED: real site and localhost → production (unchanged), unknown or look-alike addresses refused, staging empty until approved');
