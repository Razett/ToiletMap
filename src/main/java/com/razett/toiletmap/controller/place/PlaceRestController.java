package com.razett.toiletmap.controller.place;

import com.razett.toiletmap.entity.Users;
import com.razett.toiletmap.model.KakaoPlace;
import com.razett.toiletmap.model.LoginUser;
import com.razett.toiletmap.model.PlaceInfoDTO;
import com.razett.toiletmap.model.ToiletDTO;
import com.razett.toiletmap.model.request.AddToiletREQ;
import com.razett.toiletmap.model.request.GetToiletREQ;
import com.razett.toiletmap.model.request.SearchPlaceREQ;
import com.razett.toiletmap.service.PlaceSearchService;
import com.razett.toiletmap.service.PlaceService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * 장소 관련 Rest Controller
 *
 * @since 2025-06-03 v1.0.0
 * @author JiwonJeong
 * @version 1.0.0
 */
@RestController
@RequestMapping("/rest/place")
@RequiredArgsConstructor
public class PlaceRestController {

    private final PlaceSearchService searchService;
    private final PlaceService placeService;

    @PostMapping("/search")
    public ResponseEntity<List<KakaoPlace>> searchPlace(@RequestBody SearchPlaceREQ req, @AuthenticationPrincipal LoginUser user) {
        if (req.getKeyword() == null || req.getKeyword().isBlank() || req.getKeyword().length() > 100
                || req.getStart() == null || req.getStart() < 0 || req.getStart() >= 45
                || req.getCount() == null || req.getCount() < 1 || req.getCount() > 15) {
            return ResponseEntity.badRequest().build();
        }
        req.setKeyword(req.getKeyword().strip());
        try {
            var results = searchService.search(req);
            for (var place : results) {
                var saved = placeService.findByPlaceId(place.getId());
                if (saved != null) {
                    place.setToiletDTO(placeService.findToiletbyPlace(saved, user.getUsersDTO().getIdx()));
                    place.setIsSaved(place.getToiletDTO() != null);
                }
            }
            placeService.loadDetails(results.stream().map(KakaoPlace::getToiletDTO)
                    .filter(java.util.Objects::nonNull).toList(), user.getUsersDTO().getIdx());
            return ResponseEntity.ok(results);
        } catch (PlaceSearchService.SearchUnavailable e) {
            return ResponseEntity.status(502).build();
        }
    }

    static boolean valid(AddToiletREQ input) {
        var score = input.getScore();
        var floor = input.getFloor();
        return (score == null || (score.signum() > 0 && score.compareTo(java.math.BigDecimal.valueOf(5)) <= 0
                && score.remainder(new java.math.BigDecimal("0.5")).signum() == 0))
                && (floor == null || (floor >= -99 && floor <= 999))
                && (input.getMemo() == null || input.getMemo().length() <= 512)
                && validPassword(input.getManNeedKey(), input.getManPW())
                && validPassword(input.getWomanNeedKey(), input.getWomanPW());
    }

    private static boolean validPassword(Boolean key, String password) {
        return key != null && (key || (password != null && !password.isBlank() && password.length() <= 10));
    }

    @PostMapping("/update")
    public ResponseEntity<ToiletDTO> update(@RequestBody AddToiletREQ input, @AuthenticationPrincipal LoginUser user) {
        if (!valid(input)) return ResponseEntity.badRequest().build();
        Long id;
        try {
            id = Long.valueOf(input.getId());
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().build();
        }
        return ResponseEntity.of(placeService.update(id, user.getUsersDTO().getIdx(), input));
    }

    public record DeleteRequest(Long id) {}

    @PostMapping("/delete")
    public ResponseEntity<Void> delete(@RequestBody DeleteRequest input, @AuthenticationPrincipal LoginUser user) {
        if (input.id() == null) return ResponseEntity.badRequest().build();
        return placeService.delete(input.id(), user.getUsersDTO().getIdx())
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    @PostMapping("/add")
    public ResponseEntity<String> addToilet(@RequestBody AddToiletREQ addToiletREQ, @AuthenticationPrincipal LoginUser loginUser) {
        if (!valid(addToiletREQ)) return ResponseEntity.badRequest().build();
        PlaceInfoDTO placeInfoDTO = new PlaceInfoDTO();
        ToiletDTO toiletDTO = new ToiletDTO();

        if (loginUser != null) {
            placeInfoDTO.setUser(Users.builder().idx(loginUser.getUsersDTO().getIdx()).build());
            toiletDTO.setUsers(Users.builder().idx(loginUser.getUsersDTO().getIdx()).build());
        } else {
            return ResponseEntity.badRequest().build();
        }

        placeInfoDTO.setTitle(addToiletREQ.getTitle());
        placeInfoDTO.setRoadAddress(addToiletREQ.getRoadAddress());
        placeInfoDTO.setPlaceId(addToiletREQ.getPlace_id());
        placeInfoDTO.setLink("null");
        placeInfoDTO.setMapx("null");
        placeInfoDTO.setMapy("null");

        placeInfoDTO.setLatitude(addToiletREQ.getLatitude());
        placeInfoDTO.setLongitude(addToiletREQ.getLongitude());

        if (addToiletREQ.getId() != null && !addToiletREQ.getId().isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        toiletDTO.setManPW(addToiletREQ.getManNeedKey() ? "" : addToiletREQ.getManPW());
        toiletDTO.setManNeedKey(addToiletREQ.getManNeedKey());


        toiletDTO.setWomanPW(addToiletREQ.getWomanNeedKey() ? "" : addToiletREQ.getWomanPW());
        toiletDTO.setWomanNeedKey(addToiletREQ.getWomanNeedKey());
        toiletDTO.setPaperAvailable(addToiletREQ.getPaperAvailable());
        toiletDTO.setFloor(addToiletREQ.getFloor());
        toiletDTO.setScore(addToiletREQ.getScore());

        toiletDTO.setMemo(addToiletREQ.getMemo());

        Long savedToiletId = placeService.saveToilet(placeInfoDTO, toiletDTO);

        return savedToiletId == null ? ResponseEntity.badRequest().build() : ResponseEntity.ok(savedToiletId.toString());
    }

    @PostMapping("/nearby")
    public ResponseEntity<List<ToiletDTO>> getNearByToilet(@RequestBody GetToiletREQ getToiletREQ, @AuthenticationPrincipal LoginUser user) {
        List<ToiletDTO> toiletDTOList;
        try {
            toiletDTOList = placeService.getNearByToilets(getToiletREQ, user.getUsersDTO().getIdx());
        } catch (Exception e) {
            return ResponseEntity.internalServerError().build();
        }

        return ResponseEntity.ok(toiletDTOList);
    }
}
