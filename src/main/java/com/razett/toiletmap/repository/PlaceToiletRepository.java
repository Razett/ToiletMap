package com.razett.toiletmap.repository;

import com.razett.toiletmap.entity.Place;
import com.razett.toiletmap.entity.PlaceToilet;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface PlaceToiletRepository extends JpaRepository<PlaceToilet, Long> {
    java.util.Optional<PlaceToilet> findByIdAndUser_Idx(Long id, Long idx);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from PlaceToilet t where t.id = :id")
    java.util.Optional<PlaceToilet> lockForReport(@Param("id") Long id);

    List<PlaceToilet> findByPlace(Place place);

    @Query(value = """
            SELECT pt.*, (
                6371 * acos(
                    cos(radians(:lat)) * cos(radians(p.latitude)) * cos(radians(p.longitude) - radians(:lng)) +
                    sin(radians(:lat)) * sin(radians(p.latitude))
                )
            ) AS distance
            FROM place_toilet pt
            JOIN place p ON pt.place_id = p.id
            WHERE :filter = 'ALL'
               OR (:filter = 'RATED' AND pt.score >= 30)
               OR (:filter = 'PAPER' AND EXISTS (
                   SELECT 1 FROM toilet_supply s WHERE s.toilet_id = pt.id AND s.paper_available = 1
               ))
            ORDER BY distance ASC, pt.id ASC
            LIMIT :page, :count
            """, nativeQuery = true)
    List<PlaceToilet> findNearByToilets(@Param("lat") double lat, @Param("lng") double lng,
            @Param("page") int page, @Param("count") int count, @Param("filter") String filter);

}
