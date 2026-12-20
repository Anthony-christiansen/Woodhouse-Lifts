# Staging — a separate test copy of Woodhouse Lifts

Status: **planned, not created.** Nothing in this file has been set up yet. Creating the staging project, the preview
site or any key needs the owner's explicit approval (readiness plan, 2026-12-20). Production is never used for testing.

## Why
Usability testing, onboarding trials, fake workouts and account deletion must never touch the database that holds real
training history. Staging is a complete copy of the app wired to its **own** Supabase project, with its own sign-ins.

## How the app knows where it is (`env.js`, 1.23.4)
The page's own address decides; nothing a user types can change it.

| Address | Backend | Notes |
|---|---|---|
| The real site (`anthony-christiansen.github.io/Woodhouse-Lifts/`) | production | unchanged |
| `localhost`, `127.0.0.1` | **never production.** An explicit test project only: the test suite's mock declares a fake one; otherwise the staging project once configured; otherwise it refuses to start | development and the test suite |
| a host listed in `STAGING.hosts` | the staging project | shows a **TEST SITE** bar and "TEST —" in the title; refuses to start until URL, key and site URL are filled in, and if the URL is production's |
| anything else | none: the app refuses to start | "Woodhouse Lifts can't start here"; no database client is created |

Tests: `test/env.test.mjs`, `test/e2e/env254.py`.

## Setup steps (each needs approval; in this order)
1. **Supabase project** `woodhouse-lifts-staging`, same organization and region as production. Own keys, own users.
   Shares nothing with production.
2. **Schema:** apply every file in `supabase/migrations/` in filename order (Supabase CLI, linked to the staging project
   only). Then run, against staging: the isolation matrix (`test/isolation.check.mjs` logic), the rollback checks, and
   a read-only comparison of tables, policies and grants with production's catalog.
3. **Auth settings (staging):** email confirmation on; Site URL and redirect allow-list = the staging site only;
   minimum password length 8; leaked-password protection if the plan allows; public sign-ups **off** (testers are
   invited); a custom SMTP sender with a verified domain (owner decision: provider and domain).
4. **Test accounts:** 3–5 invited accounts on a tester-controlled email domain. Synthetic programs only, created
   through the app or a seed script. **Production data is never copied.**
5. **Preview site:** a separate GitHub Pages site (its own repository) deployed from this repository's `staging`
   branch. A Pages site is public, so the TEST bar, invite-only sign-up and synthetic data are what keep it safe; it
   holds no real data.
6. **Fill in `env.js` `STAGING`** (host, project URL, publishable key, site URL) in a small PR. The publishable key is
   public by design. **Never** put a service key, database password or SMTP password in the repository
   (`test/env.test.mjs` and the privacy check refuse service keys).
7. **Server-side functions** (account deletion, later): deployed to staging first, secrets stored as Supabase function
   secrets only.
8. **Exit criteria before anything is promoted to production:** all suites green on staging; deletion and export run
   end to end by a tester; confirmation and reset emails arrive on two mail providers; the owner approves.

## Undo
Staging can be deleted at any time without affecting production: remove the `STAGING` values from `env.js` (the
staging site then refuses to start), delete the preview site and pause or delete the staging project.
