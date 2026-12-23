package com.razett.toiletmap.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.razett.toiletmap.model.KakaoPlace;
import com.razett.toiletmap.model.request.SearchPlaceREQ;
import com.razett.toiletmap.properties.KakaoAppKey;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.ArrayList;
import java.util.List;

@Slf4j
@Service
public class PlaceSearchService {
    private final KakaoAppKey kakao;
    private final ObjectMapper mapper;
    private final RestClient client;

    public PlaceSearchService(KakaoAppKey kakao, ObjectMapper mapper, RestClient.Builder builder) {
        this.kakao = kakao;
        this.mapper = mapper;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(5000);
        client = builder.requestFactory(factory).build();
    }

    public List<KakaoPlace> search(SearchPlaceREQ req) {
        try {
            if (StringUtils.hasText(kakao.getRest())) return searchKakao(req);
        } catch (RuntimeException e) {
            logFailure("Kakao", e);
        }
        throw new SearchUnavailable();
    }

    public static class SearchUnavailable extends RuntimeException {}

    private void logFailure(String provider, RuntimeException error) {
        // Never log the URL, authorization headers, search terms or coordinates.
        log.warn("{} place search failed: {}", provider, error instanceof RestClientResponseException response
                ? response.getStatusCode().value() : error.getClass().getSimpleName());
    }

    private List<KakaoPlace> searchKakao(SearchPlaceREQ req) {
        var uri = UriComponentsBuilder.fromUriString("https://dapi.kakao.com/v2/local/search/keyword.json")
                .queryParam("query", "{q}").queryParam("page", req.getStart() + 1)
                .queryParam("size", req.getCount());
        if (StringUtils.hasText(req.getLatitude()) && StringUtils.hasText(req.getLongitude())) {
            uri.queryParam("x", req.getLongitude()).queryParam("y", req.getLatitude()).queryParam("sort", "distance");
        }
        JsonNode body = client.get().uri(uri.encode().buildAndExpand(req.getKeyword()).toUri())
                .header("Authorization", "KakaoAK " + kakao.getRest().trim())
                .retrieve().body(JsonNode.class);
        if (body == null || !body.path("documents").isArray()) throw new SearchUnavailable();
        boolean end = body.path("meta").path("is_end").asBoolean();
        List<KakaoPlace> result = new ArrayList<>();
        for (var item : body.path("documents")) {
            KakaoPlace place = mapper.convertValue(item, KakaoPlace.class);
            place.set_end(end);
            result.add(place);
        }
        return result;
    }
}
