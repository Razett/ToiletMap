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
import com.razett.toiletmap.model.LoginUser;
import com.razett.toiletmap.entity.ToiletSupply;
import com.razett.toiletmap.repository.ToiletSupplyRepository;
import com.razett.toiletmap.repository.ToiletReportRepository;
import java.time.Instant;
import java.util.HashMap;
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
    private final ToiletSupplyRepository supplies;
    private final ToiletReportRepository reports;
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
        dto.setEditable(LoginUser.isAdmin(userId) || (userId != null && entry.getUser() != null
                && userId.equals(entry.getUser().getIdx())));
        return dto;
    }

    public void loadDetails(List<ToiletDTO> entries, Long userId) {
        if (entries.isEmpty()) return;
        var paper = new HashMap<Long, Boolean>();
        var ids = entries.stream().map(ToiletDTO::getId).toList();
        var pending = userId == null || LoginUser.isAdmin(userId)
                ? java.util.Set.<Long>of() : reports.pendingToiletIds(userId, ids);
        supplies.findAllById(ids)
                .forEach(s -> paper.put(s.getToiletId(), s.isPaperAvailable()));
        entries.forEach(t -> {
            t.setPaperAvailable(paper.get(t.getId()));
            t.setReportPending(pending.contains(t.getId()));
        });
    }

    private void saveSupply(Long id, Boolean available) {
        if (available != null) supplies.save(new ToiletSupply(id, available));
    }

    @Transactional(readOnly = true)
    public Optional<ToiletDTO> reportEntry(Long id, Long userId) {
        if (!LoginUser.isAdmin(userId)) return Optional.empty();
        return placeToiletRepository.findById(id).map(entry -> {
            var dto = describe(entry, userId);
            dto.setPlaceInfoDTO(placeMapper.toDTO(entry.getPlace()));
            loadDetails(List.of(dto), userId);
            return dto;
        });
    }

    @Transactional(readOnly = true)
    public ToiletDTO findToiletbyPlace(PlaceInfoDTO place, Long userId) {
        return placeToiletRepository.findByPlace(Place.builder().id(place.getId()).build()).stream()
                .map(entry -> describe(entry, userId))
                .max(java.util.Comparator.comparing(ToiletDTO::isEditable)).orElse(null);
    }

    private Optional<PlaceToilet> findEditable(Long id, Long userId) {
        if (userId == null) return Optional.empty();
        return LoginUser.isAdmin(userId) ? placeToiletRepository.findById(id)
                : placeToiletRepository.findByIdAndUser_Idx(id, userId);
    }

    @Transactional
    public Optional<ToiletDTO> update(Long id, Long userId, AddToiletREQ input) {
        return findEditable(id, userId).filter(entry -> input.getReportId() == null ||
                (LoginUser.isAdmin(userId) && reports.resolve(input.getReportId(), id, Instant.now()) == 1))
                .map(entry -> {
            entry.setManNeedKey(input.getManNeedKey());
            entry.setWomanNeedKey(input.getWomanNeedKey());
            entry.setManPW(input.getManNeedKey() ? "" : input.getManPW());
            entry.setWomanPW(input.getWomanNeedKey() ? "" : input.getWomanPW());
            entry.setScore(PlaceToiletMapper.storedScore(input.getScore()));
            entry.setFloor(input.getFloor());
            entry.setMemo(input.getMemo());
            saveSupply(id, input.getPaperAvailable());
            entityManager.flush();
            entityManager.refresh(entry);
            var dto = describe(entry, userId);
            loadDetails(List.of(dto), userId);
            return dto;
        });
    }

    @Transactional
    public boolean delete(Long id, Long userId) {
        return findEditable(id, userId).map(entry -> {
            supplies.deleteById(id);
            reports.resolveDeleted(id, Instant.now());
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

        saveSupply(savedPlaceToilet.getId(), toiletDTO.getPaperAvailable());
        return savedPlaceToilet.getId();
    }

    @Transactional(readOnly = true)
    public List<ToiletDTO> getNearByToilets(GetToiletREQ getToiletREQ, Long userId) {
        var filter = getToiletREQ.getFilter() == null ? GetToiletREQ.Filter.ALL : getToiletREQ.getFilter();
        int offset = getToiletREQ.getPage() * getToiletREQ.getCount();
        List<PlaceToilet> placeToiletList = placeToiletRepository.findNearByToilets(
                getToiletREQ.getLat(), getToiletREQ.getLng(), offset, getToiletREQ.getCount(), filter.name());

        List<ToiletDTO> toiletDTOList = new ArrayList<>();

        placeToiletList.forEach(placeToilet -> {
            ToiletDTO toiletDTO = describe(placeToilet, userId);

            toiletDTO.setPlaceInfoDTO(placeMapper.toDTO(placeToilet.getPlace()));

            toiletDTOList.add(toiletDTO);
        });

        loadDetails(toiletDTOList, userId);
        return toiletDTOList;
    }
}
