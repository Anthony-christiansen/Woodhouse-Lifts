-- Rollback for 20261221000000_account_deletion: removes the function. No data is involved. The delete-account Edge
-- Function must be removed (or left undeployed) first, or it will report that deletion is unavailable.
drop function if exists public.delete_account_data(uuid);
