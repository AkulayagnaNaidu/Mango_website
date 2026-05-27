-- Run only if you have an existing users table with SERIAL integer ids.
-- Back up your database before running. Fresh installs should use schema.sql via prisma db push.

-- Drop orders if re-running (optional)
-- DROP TABLE IF EXISTS orders;

CREATE TABLE IF NOT EXISTS users_new (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE,
  mobile_number VARCHAR(15) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Migrate existing users to mango_user_* ids (example — adjust if you have data)
-- INSERT INTO users_new (id, name, email, mobile_number, password, created_at)
-- SELECT 'mango_user_' || gen_random_uuid()::text, name, NULL, mobile_number, password, created_at FROM users;

-- DROP TABLE users;
-- ALTER TABLE users_new RENAME TO users;
