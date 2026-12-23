package com.razett.toiletmap.security.config;

import com.razett.toiletmap.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.authentication.builders.AuthenticationManagerBuilder;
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
@RequiredArgsConstructor
public class SpringSecurityConfig {

    private final UserService userService;
    private final PasswordEncoder passwordEncoder;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, @Value("${JWT_SECRET:}") String secret) throws Exception {
        JwtCookie jwt = new JwtCookie(userService, secret);
        http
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
                        .failureHandler((req, res, error) -> res.setStatus(401)).permitAll())
                .logout(logout -> logout.logoutUrl("/rest/auth/logout").deleteCookies("tm_access")
                        .logoutSuccessHandler((req, res, auth) -> res.setStatus(204)))
                .exceptionHandling(errors -> errors.authenticationEntryPoint((req, res, error) -> {
                    if (req.getRequestURI().startsWith("/rest/")) res.setStatus(401);
                    else res.sendRedirect("/login");
                }));

        return http.build();
    }

    @Autowired
    public void configureGlobal(AuthenticationManagerBuilder auth) throws Exception {
        auth.userDetailsService(userService).passwordEncoder(passwordEncoder);
    }
}