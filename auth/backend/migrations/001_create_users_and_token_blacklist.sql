-- Non-destructive: only creates tables that do not exist yet.
-- Safe to run against a database that already holds data from other modules.

CREATE TABLE IF NOT EXISTS users (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  first_name          VARCHAR(50)  NOT NULL,
  last_name           VARCHAR(50)  NOT NULL,
  email               VARCHAR(255) NOT NULL,
  password_hash       VARCHAR(255) NOT NULL,
  role                ENUM('student','lecturer','admin') NOT NULL DEFAULT 'student',
  university_id       VARCHAR(50)  NULL COMMENT 'Student number or staff number',
  department          VARCHAR(100) NULL,
  phone               VARCHAR(30)  NULL,
  bio                 TEXT         NULL,
  avatar_url          VARCHAR(500) NULL,
  is_active           TINYINT(1)   NOT NULL DEFAULT 1,
  last_login_at       DATETIME     NULL,
  password_changed_at DATETIME     NULL,
  created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_university_id (university_id),
  KEY idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Tokens revoked by logout, kept until they would have expired anyway.
CREATE TABLE IF NOT EXISTS token_blacklist (
  jti        CHAR(36) NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (jti),
  KEY idx_token_blacklist_expires (expires_at),
  CONSTRAINT fk_token_blacklist_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
