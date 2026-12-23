package com.razett.toiletmap.model.mapper;

import com.razett.toiletmap.entity.PlaceToilet;
import com.razett.toiletmap.model.ToiletDTO;
import lombok.RequiredArgsConstructor;
import org.modelmapper.ModelMapper;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/**
 * Place Entity와 DTO 사이간 변환 Component
 *
 * @since 2025-05-25 v1.0.0
 * @author JiwonJeong
 * @version 1.0.0
 */
@Component
@RequiredArgsConstructor
public class PlaceToiletMapper {
    private final ModelMapper modelMapper;

    public static Integer storedScore(BigDecimal score) {
        return score == null ? null : score.movePointRight(1).intValueExact();
    }

    public ToiletDTO toDTO(PlaceToilet entry) {
        if (entry == null) return null;
        ToiletDTO dto = modelMapper.map(entry, ToiletDTO.class);
        dto.setScore(entry.getScore() == null ? null : BigDecimal.valueOf(entry.getScore(), 1));
        return dto;
    }

    public PlaceToilet toEntity(ToiletDTO dto) {
        if (dto == null) return null;
        PlaceToilet entry = modelMapper.map(dto, PlaceToilet.class);
        entry.setScore(storedScore(dto.getScore()));
        return entry;
    }
}
