package com.razett.toiletmap.entity;

import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "login_attempt", indexes = @Index(name = "login_attempt_expiry", columnList = "expires_at"))
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class LoginAttempt {
    public static final int LIMIT = 5;
    private static final long WINDOW = 900;
    private static final long FIRST_DELAY = 15;

    @Id
    @Column(name = "login_key", length = 64)
    private String loginKey;
    @Column(nullable = false)
    private int failures;
    @Column(name = "blocked_until", nullable = false)
    private long blockedUntil;
    @Column(name = "expires_at", nullable = false)
    private long expiresAt;

    public LoginAttempt(String loginKey) {
        this.loginKey = loginKey;
    }

    // All timestamps are epoch milliseconds. Blocked requests never extend the wait.
    public long remainingSeconds(long now) {
        return Math.max(0, (blockedUntil - now + 999) / 1000);
    }

    public int failuresInRound() {
        return failures == 0 ? 0 : (failures - 1) % LIMIT + 1;
    }

    public long delaySeconds() {
        int round = Math.max(0, (failures - 1) / LIMIT);
        return Math.min(WINDOW, FIRST_DELAY << Math.min(6, round));
    }

    public void fail(long now) {
        if (now >= expiresAt) failures = 0;
        failures++;
        blockedUntil = failuresInRound() == LIMIT ? now + delaySeconds() * 1000 : 0;
        expiresAt = Math.max(now, blockedUntil) + WINDOW * 1000;
    }
}
