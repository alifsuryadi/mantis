-- Rename the built-in break-glass account from ARTEX to admin, so the console
-- no longer shows the upstream project name. The server looks the account up by
-- this name (server/auth.go adminUsername) and issues session tokens with it as
-- the subject, so tokens issued to ARTEX stop working and the operator signs in
-- again as admin. Approval and audit records keep the name they were written with.
--
-- A database that already has a different user named admin cannot take the
-- rename; stop here rather than hand that user the break-glass role.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM users WHERE lower(username) = 'admin')
     AND EXISTS (SELECT 1 FROM users WHERE lower(username) = 'artex') THEN
    RAISE EXCEPTION 'cannot rename user ARTEX to admin: a user named admin already exists; rename or remove it first';
  END IF;
  UPDATE users
     SET username = 'admin',
         display_name = CASE WHEN display_name = 'ARTEX' THEN 'Admin' ELSE display_name END,
         updated_at = now()
   WHERE lower(username) = 'artex';
END
$$;
