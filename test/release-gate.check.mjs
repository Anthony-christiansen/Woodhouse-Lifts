// WL-067–070 (owner-approved 2027-01-02, decision B): the release gate. Merging to main must not publish the app; only
// .github/workflows/release.yml publishes, and only a commit that is on main and has a green "all tests passed" check.
// Part 1 reads the workflow files. Part 2 runs the workflow's own "Check the commit" script against a throwaway git
// repository with a stand-in `gh`, so the refusals (RG tests) are proven by running them, not by reading them.
import { readFileSync, writeFileSync, mkdtempSync, chmodSync, rmSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) fails.push(m); };
const root = new URL('..', import.meta.url).pathname;
const rel = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8');
const tests = readFileSync(join(root, '.github/workflows/tests.yml'), 'utf8');

// ---------- part 1: what the workflows say ----------
const on = rel.match(/^on:\n([\s\S]*?)^\S/m)?.[1] || '';
ok(/^\s+workflow_dispatch:/m.test(on), 'release.yml runs on workflow_dispatch');
ok(!/^\s+(push|pull_request|pull_request_target|schedule|workflow_run|release):/m.test(on), 'release.yml has no automatic trigger (push, PR, schedule …)');
ok(/github\.ref != 'refs\/heads\/main'/.test(rel), 'release.yml refuses to run from any branch but main');
ok(/^permissions:\n\s+contents: read\n/m.test(rel), 'release.yml defaults to read-only permissions');
ok((rel.match(/contents: write/g) || []).length === 1, 'only the record job can write (to move live)');
ok(/needs: verify/.test(rel) && /needs: \[verify, deploy\]/.test(rel), 'deploy waits for verify; record waits for both');
ok(/environment:\n\s+name: github-pages/.test(rel), 'deploy uses the github-pages environment (an owner approval can be added there)');
ok(/cancel-in-progress: false/.test(rel), 'two releases never race');
// inputs reach shell only through env (never pasted into a run: script, where a crafted value could run commands)
const runBlocks = (() => { const L = rel.split('\n'), out = [];
  L.forEach((l, i) => { const m = l.match(/^(\s*)(?:- )?run: ?(\|)?(.*)$/); if (!m) return;
    if (!m[2]) { out.push(m[3]); return; }
    const ind = m[1].length; const b = []; for (let k = i + 1; k < L.length && (!L[k].trim() || L[k].search(/\S/) > ind); k++) b.push(L[k]); out.push(b.join('\n')); });
  return out; })();
ok(runBlocks.length >= 6, 'found the run scripts');
ok(!runBlocks.some(b => /\$\{\{\s*(inputs|github\.event\.inputs)\./.test(b)), 'inputs are never interpolated into run scripts');
ok(/check_name=all%20tests%20passed/.test(rel) && /conclusion == "success"/.test(rel), 'a release needs a green "all tests passed" on that commit');
// tests.yml must not publish anything
ok(!/deploy-pages|upload-pages-artifact|pages:\s*write/.test(tests), 'tests.yml does not deploy');

// ---------- part 2: run the verify script ----------
const script = (() => {
  const i = rel.indexOf('id: check'); const j = rel.indexOf('run: |', i);
  const lines = rel.slice(j).split('\n').slice(1); const out = [];
  for (const l of lines) { if (l.trim() && !/^ {10}/.test(l)) break; out.push(l.slice(10)); }
  return out.join('\n');
})();
ok(script.includes('merge-base --is-ancestor "$SHA" origin/main'), 'extracted the verify script');

const tmp = mkdtempSync(join(tmpdir(), 'relgate-'));
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } }).trim();
try {
  const origin = join(tmp, 'origin.git'), work = join(tmp, 'work'), bin = join(tmp, 'bin');
  git(tmp, 'init', '-q', '--bare', '-b', 'main', origin);
  git(tmp, 'clone', '-q', origin, work);
  const commit = m => { writeFileSync(join(work, 'f.txt'), m); git(work, 'add', '.'); git(work, 'commit', '-q', '-m', m); return git(work, 'rev-parse', 'HEAD'); };
  const c1 = commit('c1'), c2 = commit('c2'), c3 = commit('c3');
  git(work, 'push', '-q', 'origin', 'HEAD:main');
  git(work, 'checkout', '-q', '-b', 'feature', c2); const side = commit('side');   // a commit that is not on main
  git(work, 'push', '-q', 'origin', 'feature');
  git(work, 'checkout', '-q', 'main'); git(work, 'fetch', '-q', 'origin');
  // stand-in gh: prints how many green "all tests passed" runs the commit has (GREEN lists the green commits)
  execFileSync('mkdir', ['-p', bin]);
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\ncase "$*" in *"$GREEN_ONE"*) echo 1;; *"$GREEN_TWO"*) echo 1;; *) echo 0;; esac\n'); chmodSync(join(bin, 'gh'), 0o755);
  const run = (sha, mode, green = []) => spawnSync('bash', ['-c', script], { cwd: work, encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SHA: sha, MODE: mode, GITHUB_REPOSITORY: 'o/r', GITHUB_OUTPUT: join(tmp, 'out'), GITHUB_STEP_SUMMARY: join(tmp, 'sum'), GREEN_ONE: green[0] || 'none', GREEN_TWO: green[1] || 'none' } });
  const refused = (r, why) => r.status !== 0 && r.stdout.includes(why);

  // no live branch yet (first release after cutover)
  ok(run(c2, 'release', [c2]).status === 0, 'RG: first release of a green main commit is allowed');
  ok(refused(run('abc', 'release', [c2]), 'full 40-character'), 'RG: a short or malformed sha is refused');
  ok(refused(run('0'.repeat(40), 'release'), 'not a commit'), 'RG: an unknown commit is refused');
  ok(refused(run(side, 'release', [side]), 'is not on main'), 'RG-04: a commit that is not on main is refused, even if green');
  ok(refused(run(c3, 'release', []), 'is not green'), 'RG-04: a main commit without a green "all tests passed" is refused');
  // live = c2
  git(work, 'push', '-q', 'origin', `${c2}:refs/heads/live`);
  ok(run(c3, 'release', [c3]).status === 0, 'RG-02: a newer green main commit is released');
  ok(refused(run(c1, 'release', [c1]), 'older than what is live'), 'RG: release mode never goes backwards by accident');
  ok(run(c1, 'rollback').status === 0, 'RG-03: rollback to an older main commit is allowed on purpose');
  ok(refused(run(side, 'rollback'), 'is not on main'), 'RG: rollback only to commits on main');
  ok(run(c2, 'release', [c2]).status === 0, 'RG: re-publishing what is live is allowed (idempotent)');
  let out = ''; try { out = readFileSync(join(tmp, 'out'), 'utf8'); } catch {}
  ok(out.includes(`sha=${c2}`), 'verify passes the exact sha on to deploy');
} finally { rmSync(tmp, { recursive: true, force: true }); }

if (fails.length) { console.error('RELEASE GATE CHECK FAILED\n' + fails.join('\n')); process.exit(1); }
console.log(`RELEASE GATE CHECK PASSED (${n} checks)`);
