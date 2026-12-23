package com.razett.toiletmap.config;

import com.razett.toiletmap.properties.ResourceLocation;
import com.razett.toiletmap.properties.UriPath;
import java.nio.file.Path;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Web Resources를 정적 배포하기 위한 Config
 *
 * @since 2025-05-25 v1.0.0
 * @author JiwonJeong
 * @version 1.0.0
 */
@Configuration
@RequiredArgsConstructor
public class WebMvcConfig implements WebMvcConfigurer {

    private final UriPath uriPath;
    private final ResourceLocation resourceLocation;

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler(uriPath.getData() + "/**")
                .addResourceLocations(Path.of(resourceLocation.getData()).toUri().toString());
        registry.addResourceHandler(uriPath.getCss() + "/**")
                .addResourceLocations(Path.of(resourceLocation.getCss()).toUri().toString());
        registry.addResourceHandler(uriPath.getFont() + "/**")
                .addResourceLocations(Path.of(resourceLocation.getFont()).toUri().toString());
        registry.addResourceHandler(uriPath.getJs() + "/**")
                .addResourceLocations(Path.of(resourceLocation.getJs()).toUri().toString());
        registry.addResourceHandler(uriPath.getAsset() + "/**")
                .addResourceLocations(Path.of(resourceLocation.getAsset()).toUri().toString());
    }
}
