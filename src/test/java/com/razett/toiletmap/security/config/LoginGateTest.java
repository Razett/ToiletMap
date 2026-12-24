package com.razett.toiletmap.security.config;

import com.razett.toiletmap.entity.LoginAttempt;
import com.razett.toiletmap.entity.Users;
import com.razett.toiletmap.repository.LoginAttemptRepository;
import com.razett.toiletmap.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.authentication.*;
import org.springframework.security.core.Authentication;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class LoginGateTest {
    private final LoginAttemptRepository attempts = mock(LoginAttemptRepository.class);
    private final UserRepository users = mock(UserRepository.class);
    private final Map<String, LoginAttempt> rows = new HashMap<>();
    private final LoginGate gate = new LoginGate(attempts, users);
    private final Authentication login = UsernamePasswordAuthenticationToken.unauthenticated("demo", "test");
    private final AuthenticationManager reject = input -> { throw new BadCredentialsException("Rejected"); };

    LoginGateTest() {
        when(attempts.lockAttempt(anyString())).thenAnswer(call ->
                rows.computeIfAbsent(call.getArgument(0), LoginAttempt::new));
        doAnswer(call -> rows.values().remove(call.getArgument(0))).when(attempts).delete(any());
    }

    @Test void fifthFailureBlocksBeforePasswordVerificationAcrossAccountAliases() {
        when(users.findByUsername(anyString())).thenReturn(Users.builder().idx(7L).build());
        for (int i = 1; i <= 4; i++) {
            var failure = assertThrows(LoginGate.FailedAttempt.class, () -> gate.authenticate(login, reject));
            assertEquals(i, failure.count);
        }
        var limited = assertThrows(LoginGate.Throttled.class, () -> gate.authenticate(login, reject));
        assertEquals(15, limited.remaining);
        var alias = UsernamePasswordAuthenticationToken.unauthenticated("DEMO", "test");
        assertThrows(LoginGate.Throttled.class, () -> gate.authenticate(alias, input -> fail("Should not verify")));
        assertEquals(1, rows.size());
    }

    @Test void unknownNamesHaveTheSameThresholdAndIndependentState() {
        for (int i = 0; i < 4; i++)
            assertThrows(BadCredentialsException.class, () -> gate.authenticate(login, reject));
        assertThrows(LoginGate.Throttled.class, () -> gate.authenticate(login, reject));
        var other = UsernamePasswordAuthenticationToken.unauthenticated("other", "test");
        assertThrows(BadCredentialsException.class, () -> gate.authenticate(other, reject));
        assertEquals(2, rows.size());
        assertFalse(rows.containsKey("demo"));
    }

    @Test void successClearsEarlierFailures() {
        for (int i = 0; i < 4; i++)
            assertThrows(BadCredentialsException.class, () -> gate.authenticate(login, reject));
        var verified = UsernamePasswordAuthenticationToken.authenticated("demo", null, java.util.List.of());
        assertSame(verified, gate.authenticate(login, input -> verified));
        assertTrue(rows.isEmpty());
        assertThrows(BadCredentialsException.class, () -> gate.authenticate(login, reject));
    }

    @Test void waitRoundsUpDoublesAndExpires() {
        var attempt = new LoginAttempt("example");
        long now = 1_000_000L;
        for (int i = 0; i < 5; i++) attempt.fail(now);
        assertEquals(1, attempt.remainingSeconds(now + 14_999));
        assertEquals(0, attempt.remainingSeconds(now + 15_000));
        now += 15_000;
        for (int wait : new int[]{30, 60, 120, 240, 480, 900, 900}) {
            for (int count = 1; count < 5; count++) {
                attempt.fail(now);
                assertEquals(count, attempt.failuresInRound());
                assertEquals(0, attempt.remainingSeconds(now));
            }
            attempt.fail(now);
            assertEquals(5, attempt.failuresInRound());
            assertEquals(wait, attempt.remainingSeconds(now));
            now += wait * 1000L;
        }
        attempt.fail(now + 900_000);
        assertEquals(1, attempt.failuresInRound());
        assertEquals(0, attempt.remainingSeconds(now + 900_000));
    }
}
