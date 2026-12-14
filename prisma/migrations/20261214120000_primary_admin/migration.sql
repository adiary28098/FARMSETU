-- Keep the named owner as the only platform-wide administrator.
UPDATE "User"
SET "role" = 'STAFF'::"Role"
WHERE "role" IN ('ADMIN'::"Role", 'SUPER_ADMIN'::"Role')
  AND lower("email") <> 'adiary28098@gmail.com';

UPDATE "User"
SET "role" = 'ADMIN'::"Role"
WHERE lower("email") = 'adiary28098@gmail.com';
