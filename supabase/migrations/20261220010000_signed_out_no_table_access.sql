-- 20261220010000 — the signed-out role gets no table access (audit 2026-12-20 SEC-06). Defence in depth.
-- PROPOSAL: not applied anywhere until the owner approves.
--
-- Today the "anon" role (anyone with the public key and no sign-in) holds full rights (select, insert, update, delete,
-- truncate, references, trigger) on 12 public tables, from Supabase's default privileges. Row-level security makes
-- every one of those return or change nothing (proved by test/isolation.check.mjs), so this changes no behaviour:
-- the app never reads or writes a table before sign-in (only Supabase Auth, which has its own schema).
-- It also stops new tables created by this project's migrations from getting anon rights automatically.
--
-- Not changed: the "authenticated" role, functions (already authenticated-only, migration by migration), and the
-- default privileges of Supabase's own admin role (not ours to change).
-- Rollback: supabase/ops/rollback_20261220010000_signed_out_no_table_access.sql (restores exactly the 2026-12-20 grants).

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
