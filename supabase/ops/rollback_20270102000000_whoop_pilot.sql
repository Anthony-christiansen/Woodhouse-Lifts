-- Rollback of 20270102000000_whoop_pilot.sql (WL-073 W1A). Removes every WHOOP token, cached value and connection
-- and the purge job. Nothing outside the whoop_private schema is touched, and no workout data refers to it.
-- Before running on production: disconnect each member first (whoop-disconnect revokes the access at WHOOP), or
-- revoke it in the WHOOP app, so WHOOP also stops sharing data with this app.
select cron.unschedule(jobid) from cron.job where jobname = 'whoop-cache-purge';
drop schema if exists whoop_private cascade;
