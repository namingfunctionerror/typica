-- Keep legacy usernames as stable sign-in aliases, but display only one name.
-- PostgreSQL character length counts Unicode code points, matching API validation.
WITH normalized AS (
  SELECT username,
    btrim(regexp_replace(replace(replace(display_name, chr(8232), ' '), chr(8233), ' '), '[[:cntrl:]]', ' ', 'g')) AS name
  FROM users
)
UPDATE users u
SET display_name = CASE
  WHEN char_length(n.name) >= 3 THEN left(n.name, 25)
  WHEN left(u.username, 5) <> 'user_' THEN left(u.username, 25)
  ELSE 'Typist'
END
FROM normalized n WHERE n.username=u.username;
ALTER TABLE users ADD CONSTRAINT users_display_name_length
  CHECK (char_length(display_name) BETWEEN 3 AND 25);
ALTER TABLE users ADD CONSTRAINT users_display_name_valid
  CHECK (display_name !~ '[[:cntrl:]]'
    AND position(chr(8232) IN display_name)=0
    AND position(chr(8233) IN display_name)=0);
