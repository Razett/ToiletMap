package com.razett.toiletmap.service;

import com.razett.toiletmap.entity.Place;
import com.razett.toiletmap.entity.PlaceToilet;
import com.razett.toiletmap.model.PlaceInfoDTO;
import com.razett.toiletmap.model.ToiletDTO;
import com.razett.toiletmap.model.mapper.PlaceMapper;
import com.razett.toiletmap.model.mapper.PlaceToiletMapper;
import com.razett.toiletmap.model.request.GetToiletREQ;
import com.razett.toiletmap.repository.PlaceRepository;
import com.razett.toiletmap.repository.PlaceToiletRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import com.razett.toiletmap.model.request.AddToiletREQ;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class PlaceService {
    private static final Long ADMIN_IDX = 1L;
    private final PlaceRepository placeRepository;
    private final PlaceToiletRepository placeToiletRepository;
    private final PlaceMapper placeMapper;
    private final PlaceToiletMapper placeToiletMapper;
    private final EntityManager entityManager;

    public PlaceInfoDTO findByPlaceId(String placeId) {
        return placeMapper.toDTO(placeRepository.findByPlaceId(placeId));
    }

    public boolean isSaved(String placeId) {
        PlaceInfoDTO placeInfoDTO = findByPlaceId(placeId);
        if (placeInfoDTO != null && placeInfoDTO.getId() != null) {
            return true;
        }
        return false;
    }

    private ToiletDTO describe(PlaceToilet entry, Long userId) {
        ToiletDTO dto = placeToiletMapper.toDTO(entry);
        dto.setEditable(ADMIN_IDX.equals(userId) || (userId != null && entry.getUser() != null
                && userId.equals(entry.getUser().getIdx())));
        return dto;
    }

    @Transactional(readOnly = true)
    public ToiletDTO findToiletbyPlace(PlaceInfoDTO place, Long userId) {
        return placeToiletRepository.findByPlace(Place.builder().id(place.getId()).build()).stream()
                .map(entry -> describe(entry, userId))
                .max(java.util.Comparator.comparing(ToiletDTO::isEditable)).orElse(null);
    }

    private Optional<PlaceToilet> findEditable(Long id, Long userId) {
        if (userId == null) return Optional.empty();
        return ADMIN_IDX.equals(userId) ? placeToiletRepository.findById(id)
                : placeToiletRepository.findByIdAndUser_Idx(id, userId);
    }

    @Transactional
    public Optional<ToiletDTO> update(Long id, Long userId, AddToiletREQ input) {
        return findEditable(id, userId).map(entry -> {
            entry.setManNeedKey(input.getManNeedKey());
            entry.setWomanNeedKey(input.getWomanNeedKey());
            entry.setManPW(input.getManNeedKey() ? "" : input.getManPW());
            entry.setWomanPW(input.getWomanNeedKey() ? "" : input.getWomanPW());
            entry.setScore(PlaceToiletMapper.storedScore(input.getScore()));
            entry.setFloor(input.getFloor());
            entry.setMemo(input.getMemo());
            entityManager.flush();
            entityManager.refresh(entry);
            return describe(entry, userId);
        });
    }

    @Transactional
    public boolean delete(Long id, Long userId) {
        return findEditable(id, userId).map(entry -> {
            placeToiletRepository.delete(entry);
            return true;
        }).orElse(false);
    }

    @Transactional
    public Long saveToilet(PlaceInfoDTO placeInfoDTO, ToiletDTO toiletDTO) {
        Place savedPlace;

        if (isSaved(placeInfoDTO.getPlaceId())) {
            savedPlace = placeRepository.findByPlaceId(placeInfoDTO.getPlaceId());
        } else {
            savedPlace = placeRepository.save(placeMapper.toEntity(placeInfoDTO));
        }

        PlaceToilet placeToilet = placeToiletMapper.toEntity(toiletDTO);
        placeToilet.setPlace(savedPlace);
        placeToilet.setUser(toiletDTO.getUsers());

        PlaceToilet savedPlaceToilet = placeToiletRepository.save(placeToilet);

        return savedPlaceToilet.getId();
    }

    @Transactional(readOnly = true)
    public List<ToiletDTO> getNearByToilets(GetToiletREQ getToiletREQ, Long userId) {
        getToiletREQ.setPage(getToiletREQ.getPage() * getToiletREQ.getCount());
        List<PlaceToilet> placeToiletList = placeToiletRepository.findNearByToilets(getToiletREQ.getLat(), getToiletREQ.getLng(), getToiletREQ.getPage(), getToiletREQ.getCount());

        List<ToiletDTO> toiletDTOList = new ArrayList<>();

        placeToiletList.forEach(placeToilet -> {
            ToiletDTO toiletDTO = describe(placeToilet, userId);

            toiletDTO.setPlaceInfoDTO(placeMapper.toDTO(placeToilet.getPlace()));

            toiletDTOList.add(toiletDTO);
        });

        return toiletDTOList;
    }
}
