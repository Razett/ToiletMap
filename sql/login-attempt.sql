-- MariaDB installations with automatic schema updates disabled.
CREATE TABLE IF NOT EXISTS login_attempt (
    login_key VARCHAR(64) NOT NULL PRIMARY KEY,
    failures INT NOT NULL,
    blocked_until BIGINT NOT NULL,
    expires_at BIGINT NOT NULL,
    INDEX login_attempt_expiry (expires_at)
) ENGINE=InnoDB;
