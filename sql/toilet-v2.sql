-- MariaDB. V1 can continue to manage place_toilet independently.
CREATE TABLE IF NOT EXISTS toilet_supply (
    toilet_id BIGINT NOT NULL PRIMARY KEY,
    paper_available BIT(1) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS toilet_report (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    toilet_id BIGINT NOT NULL,
    reporter_id BIGINT NOT NULL,
    message VARCHAR(512) NOT NULL,
    created_at DATETIME(6) NOT NULL,
    resolved_at DATETIME(6) NULL,
    INDEX report_inbox (resolved_at, id),
    INDEX report_toilet (toilet_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
