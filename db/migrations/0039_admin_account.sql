-- Rename the built-in break-glass account from ARTEX to admin, so the console
-- no longer shows the upstream project name. The server looks the account up by
-- this name (server/auth.go adminUsername) and issues session tokens with it as
-- the subject, so tokens issued to ARTEX stop working and the operator signs in
-- again as admin. Approval and audit records keep the name they were written with.
--
-- When both names exist:
--   - an ARTEX row that 0029 seeded again beside the break-glass admin (0029 ran
--     a second time) is unused: no password, sessions or identities. Drop it.
--   - any other ARTEX row is a real account next to a different user named
--     admin. Stop here rather than hand that user the break-glass role.
DO $$
DECLARE
  artex_id BIGINT;
  admin_id BIGINT;
BEGIN
  SELECT id INTO artex_id FROM users WHERE lower(username) = 'artex';
  SELECT id INTO admin_id FROM users WHERE lower(username) = 'admin';

  IF artex_id IS NULL THEN
    RETURN;
  END IF;

  IF admin_id IS NULL THEN
    UPDATE users
       SET username = 'admin',
           display_name = CASE WHEN display_name = 'ARTEX' THEN 'Admin' ELSE display_name END,
           updated_at = now()
     WHERE id = artex_id;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM users WHERE id = admin_id AND is_break_glass)
     AND EXISTS (SELECT 1 FROM users
                  WHERE id = artex_id AND is_break_glass AND source = 'local'
                    AND password_hash IS NULL AND disabled_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM user_sessions WHERE user_id = artex_id)
     AND NOT EXISTS (SELECT 1 FROM user_identities WHERE user_id = artex_id) THEN
    DELETE FROM users WHERE id = artex_id;
    RETURN;
  END IF;

  RAISE EXCEPTION 'cannot rename user ARTEX to admin: a user named admin already exists; rename or remove it first';
END
$$;
