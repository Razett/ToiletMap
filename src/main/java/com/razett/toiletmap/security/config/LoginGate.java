package com.razett.toiletmap.security.config;

import com.razett.toiletmap.entity.LoginAttempt;
import com.razett.toiletmap.repository.LoginAttemptRepository;
import com.razett.toiletmap.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.authentication.*;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
public class LoginGate {
    private final LoginAttemptRepository attempts;
    private final UserRepository users;

    static class FailedAttempt extends BadCredentialsException {
        final int count;

        FailedAttempt(LoginAttempt attempt) {
            super("Invalid credentials");
            count = attempt.failuresInRound();
        }
    }

    public static class Throttled extends LockedException {
        final long remaining;
        final long duration;

        Throttled(LoginAttempt attempt, long now) {
            super("Login temporarily limited");
            remaining = attempt.remainingSeconds(now);
            duration = Math.max(remaining, attempt.delaySeconds());
        }
    }

    // Use the database account ID even if its collation accepts several spellings.
    // Unknown names follow the same failure policy without storing the supplied text.
    private String keyFor(String name) {
        var user = users.findByUsername(name);
        if (user != null) return "user:" + user.getIdx();
        try {
            byte[] bytes = name.toLowerCase(Locale.ROOT).getBytes(StandardCharsets.UTF_8);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    @Transactional(noRollbackFor = {BadCredentialsException.class, Throttled.class})
    public Authentication authenticate(Authentication input, AuthenticationManager passwords) {
        String key = keyFor(input.getName());
        attempts.ensureRow(key);
        LoginAttempt attempt = attempts.lockAttempt(key);
        long now = System.currentTimeMillis();
        if (attempt.remainingSeconds(now) > 0) throw new Throttled(attempt, now);
        try {
            Authentication result = passwords.authenticate(input);
            attempts.delete(attempt);
            return result;
        } catch (BadCredentialsException failure) {
            now = System.currentTimeMillis();
            attempt.fail(now);
            if (attempt.remainingSeconds(now) > 0) throw new Throttled(attempt, now);
            throw new FailedAttempt(attempt);
        }
    }

    @Scheduled(fixedDelay = 15, timeUnit = TimeUnit.MINUTES, initialDelay = 15)
    @Transactional
    public void purgeExpired() {
        attempts.purgeExpired(System.currentTimeMillis());
    }
}
