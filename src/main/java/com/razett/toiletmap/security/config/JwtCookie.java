package com.razett.toiletmap.security.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.razett.toiletmap.service.UserService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.*;
import org.springframework.http.ResponseCookie;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.WebUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.security.*;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

import static java.nio.charset.StandardCharsets.*;

final class JwtCookie extends OncePerRequestFilter {
    private static final String NAME = "tm_access";
    private static final long TTL = 12 * 3600;
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();
    private static final String HEADER = URL.encodeToString(
            "{\"alg\":\"HS256\",\"typ\":\"JWT\"}".getBytes(UTF_8));
    private final ObjectMapper json = new ObjectMapper();
    private final SecretKeySpec key;
    private final UserService users;

    JwtCookie(UserService users, String secret) {
        this.users = users;
        byte[] bytes = secret.isEmpty() ? new SecureRandom().generateSeed(32) : Base64.getDecoder().decode(secret);
        if (bytes.length < 32) throw new IllegalArgumentException("JWT_SECRET needs at least 32 random bytes in Base64");
        key = new SecretKeySpec(bytes, "HmacSHA256");
    }

    private byte[] sign(String content) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(key);
            return mac.doFinal(content.getBytes(US_ASCII));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    void issue(HttpServletRequest request, HttpServletResponse response, String user) throws IOException {
        String payload = URL.encodeToString(json.writeValueAsBytes(Map.of(
                "sub", user, "aud", "toiletmap", "exp", Instant.now().getEpochSecond() + TTL)));
        String content = HEADER + "." + payload;
        String jwt = content + "." + URL.encodeToString(sign(content));
        response.addHeader("Set-Cookie", ResponseCookie.from(NAME, jwt).path("/").httpOnly(true)
                .secure(request.isSecure()).sameSite("Lax").maxAge(TTL).build().toString());
        response.setStatus(204);
    }

    String subject(String token) {
        String[] parts = token.split("\\.", -1);
        if (parts.length != 3 || !HEADER.equals(parts[0])) return null;
        String signature = URL.encodeToString(sign(HEADER + "." + parts[1]));
        if (!MessageDigest.isEqual(signature.getBytes(US_ASCII), parts[2].getBytes(US_ASCII))) return null;
        try {
            var claims = json.readTree(Base64.getUrlDecoder().decode(parts[1]));
            if (!"toiletmap".equals(claims.path("aud").asText()) ||
                    claims.path("exp").asLong() <= Instant.now().getEpochSecond()) return null;
            return claims.path("sub").textValue();
        } catch (IOException | IllegalArgumentException e) {
            return null;
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        Cookie cookie = WebUtils.getCookie(request, NAME);
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (cookie != null && (path.equals("/") || path.equals("/update") || path.startsWith("/rest/"))) {
            String username = subject(cookie.getValue());
            if (username != null) {
                try {
                    var user = users.loadUserByUsername(username);
                    var auth = UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities());
                    auth.eraseCredentials();
                    SecurityContextHolder.getContext().setAuthentication(auth);
                } catch (UsernameNotFoundException ignored) {
                    SecurityContextHolder.clearContext();
                }
            }
        }
        chain.doFilter(request, response);
    }
}
