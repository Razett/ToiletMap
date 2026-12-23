package com.razett.toiletmap;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.razett.toiletmap.model.request.SearchPlaceREQ;
import com.razett.toiletmap.properties.KakaoAppKey;
import com.razett.toiletmap.service.PlaceSearchService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.http.client.MockClientHttpResponse;
import org.springframework.web.client.RestClient;

import static java.nio.charset.StandardCharsets.UTF_8;
import static org.junit.jupiter.api.Assertions.*;

class PlaceSearchTest {
    private final SearchPlaceREQ req = SearchPlaceREQ.builder().keyword("평촌역 & 광장")
            .longitude("127").latitude("37").count(12).start(0).build();

    private PlaceSearchService service(String kakaoJson) {
        var builder = RestClient.builder().requestInterceptor((request, body, execution) -> {
            var uri = request.getURI();
            assertEquals("dapi.kakao.com", uri.getHost());
            assertTrue(uri.getRawQuery().contains("%26"));
            assertTrue(uri.getRawQuery().contains("x=127"));
            assertTrue(request.getHeaders().containsKey("Authorization"));
            String data = kakaoJson;
            var response = new MockClientHttpResponse(data.getBytes(UTF_8),
                    data.isEmpty() ? HttpStatus.FORBIDDEN : HttpStatus.OK);
            response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
            return response;
        });
        return new PlaceSearchService(new KakaoAppKey(null, "test"),
                new ObjectMapper(), builder);
    }

    @Test void readsKakao() {
        var results = service("""
                {"meta":{"is_end":true},"documents":[{"id":"1","place_name":"평촌역","extra":true}]}
                """).search(req);
        assertEquals("평촌역", results.get(0).getPlace_name());
        assertTrue(results.get(0).is_end());
    }

    @Test void rejectsProviderErrorWithoutSwitchingProviders() {
        assertThrows(PlaceSearchService.SearchUnavailable.class, () -> service("").search(req));
    }

    @Test void distinguishesNoMatchesFromInvalidResponse() {
        assertTrue(service("{\"documents\":[]}").search(req).isEmpty());
        assertThrows(PlaceSearchService.SearchUnavailable.class, () -> service("{}").search(req));
    }
}
