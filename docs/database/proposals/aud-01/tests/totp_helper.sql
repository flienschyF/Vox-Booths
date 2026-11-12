-- TEST SCAFFOLD ONLY (never part of a migration). Plays the role of the staff member's authenticator app:
-- vbx_test.secrets holds the base32 secrets the enrollment returned; vbx_test.code() computes the TOTP for "now + offset
-- steps" with its own base32 decoder. run-tests.sh checks it against RFC 6238 vectors and against Python's hmac.
-- Created by the local superuser in the throwaway cluster.
CREATE SCHEMA vbx_test;
CREATE TABLE vbx_test.secrets (user_id text PRIMARY KEY, secret_base32 text NOT NULL);
CREATE FUNCTION vbx_test.unbase32(p text) RETURNS bytea LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE bits text := ''; out bytea := ''::bytea; i int;
BEGIN
  FOR i IN 1 .. length(p) LOOP
    bits := bits || (position(substr(upper(p), i, 1) IN 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567') - 1)::bit(5)::text;
  END LOOP;
  FOR i IN 0 .. length(bits) / 8 - 1 LOOP out := out || decode(lpad(to_hex(substr(bits, i * 8 + 1, 8)::bit(8)::int), 2, '0'), 'hex'); END LOOP;
  RETURN out;
END $fn$;
CREATE FUNCTION vbx_test.hotp(p_key bytea, p_step bigint, p_digits int) RETURNS text LANGUAGE sql IMMUTABLE SECURITY DEFINER
  SET search_path = pg_catalog, pg_temp AS $$
  SELECT lpad(((((get_byte(h, o) & 127)::bigint << 24) | (get_byte(h, o + 1)::bigint << 16) | (get_byte(h, o + 2)::bigint << 8)
               | get_byte(h, o + 3)) % (10 ^ p_digits)::bigint)::text, p_digits, '0')
  FROM (SELECT extensions.hmac(decode(lpad(to_hex(p_step), 16, '0'), 'hex'), p_key, 'sha1') h) x, LATERAL (SELECT get_byte(h, 19) & 15 o) y $$;
CREATE FUNCTION vbx_test.totp(p_secret_base32 text, p_offset int) RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT vbx_test.hotp(vbx_test.unbase32(p_secret_base32), floor(extract(epoch FROM clock_timestamp()) / 30)::bigint + p_offset, 6) $$;
CREATE FUNCTION vbx_test.code(p_user_id text, p_offset int) RETURNS text LANGUAGE sql VOLATILE AS $$
  SELECT vbx_test.totp(secret_base32, p_offset) FROM vbx_test.secrets WHERE user_id = p_user_id $$;
CREATE FUNCTION vbx_test.fail(p_label text) RETURNS text LANGUAGE plpgsql VOLATILE AS $$
BEGIN RAISE EXCEPTION 'CHECK FAILED: %', p_label; END $$;
GRANT USAGE ON SCHEMA vbx_test TO vb_app, vb_migrator, vb_owner;
GRANT SELECT, INSERT ON vbx_test.secrets TO vb_app, vb_migrator, vb_owner;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA vbx_test TO vb_app, vb_migrator, vb_owner;
