package com.razett.toiletmap.security.config;

import com.razett.toiletmap.entity.LoginAttempt;
import com.razett.toiletmap.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.authentication.ProviderManager;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.config.http.SessionCreationPolicy;
import jakarta.servlet.DispatcherType;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
@EnableWebSecurity
@EnableScheduling
@RequiredArgsConstructor
public class SpringSecurityConfig {

    private final UserService userService;
    private final PasswordEncoder passwordEncoder;
    private final LoginGate loginGate;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, @Value("${JWT_SECRET:}") String secret) throws Exception {
        JwtCookie jwt = new JwtCookie(userService, secret);
        var dao = new DaoAuthenticationProvider(userService);
        dao.setPasswordEncoder(passwordEncoder);
        var passwords = new ProviderManager(dao);
        http.authenticationManager(input -> loginGate.authenticate(input, passwords))
                .authorizeHttpRequests(authorize -> authorize
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers("/mypage/**").hasAuthority("MEMBER")
                        .requestMatchers("/apple-touch-icon.png", "/manifest.json", "/serviceworker.js", "/css/**", "/js/**", "/data/**", "/asset/**", "/font/**", "/login").permitAll()
                        .anyRequest().authenticated()
                )
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                .csrf(csrf -> csrf.csrfTokenRepository(new CookieCsrfTokenRepository()))
                // JWT restoration must not trigger the new-login CSRF rotation on every request.
                .addFilterBefore(jwt, AuthorizationFilter.class)
                .formLogin(login -> login.loginPage("/login").loginProcessingUrl("/rest/auth/login")
                        .successHandler((req, res, auth) -> jwt.issue(req, res, auth.getName()))
                        .failureHandler((req, res, error) -> {
                            if (error instanceof LoginGate.FailedAttempt failure) {
                                res.setHeader("X-Login-Failures", failure.count + "/" + LoginAttempt.LIMIT);
                            }
                            if (error instanceof LoginGate.Throttled limit) {
                                res.setHeader("X-Login-Failures", LoginAttempt.LIMIT + "/" + LoginAttempt.LIMIT);
                                res.setHeader("Retry-After", Long.toString(limit.remaining));
                                res.setHeader("X-Login-Lock-Seconds", Long.toString(limit.duration));
                                res.setStatus(429);
                            } else {
                                res.setStatus(401);
                            }
                        }).permitAll())
                .logout(logout -> logout.logoutUrl("/rest/auth/logout").deleteCookies("tm_access")
                        .logoutSuccessHandler((req, res, auth) -> res.setStatus(204)))
                .exceptionHandling(errors -> errors.authenticationEntryPoint((req, res, error) -> {
                    if (req.getRequestURI().startsWith("/rest/")) res.setStatus(401);
                    else res.sendRedirect("/login");
                }));

        return http.build();
    }
}
