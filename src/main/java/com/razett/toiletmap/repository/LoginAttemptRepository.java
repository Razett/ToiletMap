package com.razett.toiletmap.repository;

import com.razett.toiletmap.entity.LoginAttempt;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface LoginAttemptRepository extends JpaRepository<LoginAttempt, String> {
    // MariaDB also serializes the first two concurrent attempts for a new key.
    @Modifying
    @Query(value = """
        INSERT INTO login_attempt (login_key, failures, blocked_until, expires_at)
        VALUES (:key, 0, 0, 0) ON DUPLICATE KEY UPDATE login_key = login_key
        """, nativeQuery = true)
    void ensureRow(@Param("key") String key);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from LoginAttempt a where a.loginKey = :key")
    LoginAttempt lockAttempt(@Param("key") String key);

    @Modifying
    @Query("delete from LoginAttempt a where a.expiresAt <= :now")
    int purgeExpired(@Param("now") long now);
}
