package com.razett.toiletmap;

import com.razett.toiletmap.controller.MainController;
import com.razett.toiletmap.config.WebMvcConfig;
import com.razett.toiletmap.properties.ResourceLocation;
import com.razett.toiletmap.properties.UriPath;
import org.springframework.context.annotation.Bean;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;
import com.razett.toiletmap.model.LoginUser;
import com.razett.toiletmap.model.UsersDTO;
import com.razett.toiletmap.security.config.PasswordEncoderConfig;
import com.razett.toiletmap.security.config.SpringSecurityConfig;
import com.razett.toiletmap.service.UserService;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.web.servlet.MockMvc;

import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(properties = "spring.thymeleaf.prefix=file:./web/html/")
@ContextConfiguration(classes = WebFlowTest.Config.class)
class WebFlowTest {
    @Configuration
    @Import({Probe.class, WebMvcConfig.class, MainController.class, SpringSecurityConfig.class, PasswordEncoderConfig.class})
    static class Config {
        @Bean
        UriPath paths() {
            return new UriPath("/data", "/css", "/font", "/js", "/asset", "/html");
        }

        @Bean
        ResourceLocation locations() {
            return new ResourceLocation("web/data", "web/css", "web/font", "web/js", "web/asset", "web/html");
        }

        @Bean
        UserService users(PasswordEncoder encoder) {
            return new UserService(null, null, encoder) {
                @Override public LoginUser loadUserByUsername(String username) {
                    UsersDTO user = new UsersDTO();
                    user.setUsername(username);
                    user.setPassword(encoder.encode("test-password"));
                    return new LoginUser(user);
                }
            };
        }
    }

    @RestController
    static class Probe {
        @PostMapping("/rest/probe")
        public String probe(@AuthenticationPrincipal LoginUser user) {
            return user.getUsername();
        }
    }

    @Autowired MockMvc mvc;

    private String csrf(MockHttpServletResponse page) throws Exception {
        var match = Pattern.compile("name=\"csrf\" content=\"([^\"]+)\"").matcher(page.getContentAsString());
        assertTrue(match.find());
        return match.group(1);
    }

    @Test void loginMapLogout() throws Exception {
        var page = mvc.perform(get("/login")).andExpect(status().isOk()).andReturn().getResponse();
        mvc.perform(post("/rest/auth/login")).andExpect(status().isForbidden());
        mvc.perform(post("/rest/place/nearby").cookie(page.getCookie("XSRF-TOKEN"))
                .header("X-XSRF-TOKEN",csrf(page))).andExpect(status().isUnauthorized());
        var login = mvc.perform(post("/rest/auth/login").secure(true)
                        .cookie(page.getCookie("XSRF-TOKEN")).header("X-XSRF-TOKEN", csrf(page))
                        .param("username","tester").param("password","test-password"))
                .andExpect(status().isNoContent()).andExpect(cookie().httpOnly("tm_access", true))
                .andExpect(cookie().secure("tm_access", true)).andReturn().getResponse();
        Cookie access = login.getCookie("tm_access");
        mvc.perform(get("/").cookie(new Cookie("tm_access",access.getValue()+"x")))
                .andExpect(redirectedUrl("/login"));
        var map = mvc.perform(get("/").cookie(access)).andExpect(status().isOk()).andReturn().getResponse();
        assertTrue(map.getContentAsString().contains("id=\"sheet\""));
        // The same page must be able to request multiple batches without rotating its CSRF cookie.
        for (int batch = 0; batch < 3; batch++) {
            mvc.perform(post("/rest/probe").cookie(access, map.getCookie("XSRF-TOKEN"))
                            .header("X-XSRF-TOKEN", csrf(map)))
                    .andExpect(status().isOk())
                    .andExpect(content().string("tester"))
                    .andExpect(cookie().doesNotExist("XSRF-TOKEN"));
        }
        mvc.perform(post("/rest/probe").cookie(access, map.getCookie("XSRF-TOKEN")))
                .andExpect(status().isForbidden());
        mvc.perform(post("/rest/auth/logout").cookie(access,map.getCookie("XSRF-TOKEN"))
                        .header("X-XSRF-TOKEN",csrf(map)))
                .andExpect(status().isNoContent()).andExpect(cookie().maxAge("tm_access",0));
    }

    @Test void pwa() throws Exception {
        for (String file : new String[]{"/css/core/base.css",
                "/css/core/dialog.css",
                "/css/core/layout.css",
                "/css/core/map.css",
                "/css/core/search.css",
                "/css/core/sheet.css",
                "/css/domains/toilet/card.css",
                "/css/domains/toilet/editor.css",
                "/css/domains/toilet/reports.css",
                "/css/pages/login.css",
                "/css/pages/map.css",
                "/css/pages/status.css",
                "/js/core/api/endpoints.js",
                "/js/core/api/mapper.js",
                "/js/core/api/service.js",
                "/js/core/common.js",
                "/js/core/http.js",
                "/js/core/location.js",
                "/js/core/map.js",
                "/js/core/search.js",
                "/js/core/sheet.js",
                "/js/core/theme.js",
                "/js/domains/toilet/api/endpoints.js",
                "/js/domains/toilet/api/mapper.js",
                "/js/domains/toilet/api/place.js",
                "/js/domains/toilet/api/report.js",
                "/js/domains/toilet/card.js",
                "/js/domains/toilet/index.js",
                "/js/pages/login.js",
                "/js/pages/map.js",
                "/asset/apple-icon-180x180.png", "/asset/streets.svg", "/asset/offline.html"}) {
            mvc.perform(get(file)).andExpect(status().isOk());
        }
        mvc.perform(get("/manifest.json")).andExpect(status().isOk());
        mvc.perform(get("/serviceworker.js")).andExpect(status().isOk());
    }
}
