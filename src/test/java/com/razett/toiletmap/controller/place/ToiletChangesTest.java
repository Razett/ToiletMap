package com.razett.toiletmap.controller.place;

import com.razett.toiletmap.entity.PlaceToilet;
import com.razett.toiletmap.model.LoginUser;
import com.razett.toiletmap.model.ToiletDTO;
import com.razett.toiletmap.model.mapper.PlaceToiletMapper;
import org.modelmapper.ModelMapper;
import com.razett.toiletmap.model.UsersDTO;
import com.razett.toiletmap.model.request.AddToiletREQ;
import com.razett.toiletmap.repository.PlaceToiletRepository;
import com.razett.toiletmap.service.PlaceService;
import org.junit.jupiter.api.Test;

import jakarta.persistence.EntityManager;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.*;

class ToiletChangesTest {
    private final AddToiletREQ input = AddToiletREQ.builder().id("7").manNeedKey(true)
            .womanNeedKey(false).womanPW("1234").memo("안쪽").score(new BigDecimal("4.5")).build();

    @Test void acceptsOnlyHalfStepsOrUnrated() {
        for (int n = 1; n <= 10; n++) {
            input.setScore(BigDecimal.valueOf(n * 5L, 1));
            assertTrue(PlaceRestController.valid(input));
        }
        input.setScore(null);
        assertTrue(PlaceRestController.valid(input));
        for (String value : new String[]{"-1", "0", "0.25", "3.9", "5.5"}) {
            input.setScore(new BigDecimal(value));
            assertFalse(PlaceRestController.valid(input));
        }
    }

    @Test void storesTenthsAndReturnsDisplayScores() {
        var mapper = new PlaceToiletMapper(new ModelMapper());
        for (int n = 1; n <= 10; n++) {
            var score = BigDecimal.valueOf(n * 5L, 1);
            var entry = mapper.toEntity(ToiletDTO.builder().score(score).build());
            assertEquals(n * 5, entry.getScore());
            assertEquals(score, mapper.toDTO(entry).getScore());
        }
        var unrated = mapper.toEntity(new ToiletDTO());
        assertNull(unrated.getScore());
        assertNull(mapper.toDTO(unrated).getScore());
    }

    private LoginUser user(long id) {
        var dto = new UsersDTO();
        dto.setUsername("tester");
        dto.setPassword("test");
        dto.setIdx(id);
        return new LoginUser(dto);
    }

    @Test void ownerCanManageOwnEntry() {
        checkManagement(3L);
    }

    @Test void administratorCanManageAnotherUsersEntry() {
        checkManagement(1L);
    }

    private void checkManagement(long actor) {
        var entry = PlaceToilet.builder().id(7L).user(com.razett.toiletmap.entity.Users.builder().idx(3L).build()).build();
        var deleted = new AtomicBoolean();
        var repo = (PlaceToiletRepository) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class[]{PlaceToiletRepository.class}, (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> args[0].equals(7L) ? Optional.of(entry) : Optional.empty();
                    case "findByPlace", "findNearByToilets" -> java.util.List.of(entry);
                    case "findByIdAndUser_Idx" -> args[0].equals(7L) && args[1].equals(3L)
                            ? Optional.of(entry) : Optional.empty();
                    case "delete" -> {
                        assertSame(entry, args[0]);
                        deleted.set(true);
                        yield null;
                    }
                    default -> throw new AssertionError(method.getName());
                });
        var flushed = new AtomicBoolean();
        var refreshed = new AtomicBoolean();
        var em = (EntityManager) Proxy.newProxyInstance(getClass().getClassLoader(),
                new Class[]{EntityManager.class}, (proxy, method, args) -> {
                    switch (method.getName()) {
                        case "flush" -> flushed.set(true);
                        case "refresh" -> {
                            assertTrue(flushed.get());
                            assertSame(entry, args[0]);
                            refreshed.set(true);
                        }
                        default -> throw new AssertionError(method.getName());
                    }
                    return null;
                });
        var mapper = new ModelMapper();
        var service = new PlaceService(null, repo, new com.razett.toiletmap.model.mapper.PlaceMapper(mapper),
                new PlaceToiletMapper(mapper), em);
        var place = new com.razett.toiletmap.model.PlaceInfoDTO();
        assertTrue(service.findToiletbyPlace(place, 1L).isEditable());
        assertFalse(service.findToiletbyPlace(place, 4L).isEditable());
        var api = new PlaceRestController(null, service);
        var deletion = new PlaceRestController.DeleteRequest(7L);
        assertEquals(404, api.update(input, user(4)).getStatusCode().value());
        assertNull(entry.getMemo());
        assertEquals(404, api.delete(deletion, user(4)).getStatusCode().value());
        assertFalse(deleted.get());
        assertFalse(flushed.get());
        var result = api.update(input, user(actor));
        assertEquals(200, result.getStatusCode().value());
        assertTrue(refreshed.get());
        var saved = result.getBody();
        assertNotNull(saved);
        assertEquals(7L, saved.getId());
        assertEquals(input.getMemo(), saved.getMemo());
        assertEquals(input.getScore(), saved.getScore());
        assertEquals(input.getWomanPW(), saved.getWomanPW());
        var request = new com.razett.toiletmap.model.request.GetToiletREQ();
        request.setLat(37.0);
        request.setLng(127.0);
        request.setCount(12);
        var nearby = service.getNearByToilets(request, actor).get(0);
        assertEquals(saved.getId(), nearby.getId());
        assertEquals(saved.getScore(), nearby.getScore());
        assertEquals(saved.getMemo(), nearby.getMemo());
        assertEquals(saved.getWomanPW(), service.findToiletbyPlace(place, actor).getWomanPW());
        assertEquals(45, entry.getScore());
        assertEquals(input.getMemo(), entry.getMemo());
        assertEquals(204, api.delete(deletion, user(actor)).getStatusCode().value());
        assertTrue(deleted.get());
    }
}
