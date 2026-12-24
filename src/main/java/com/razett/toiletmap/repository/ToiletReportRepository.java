package com.razett.toiletmap.repository;

import com.razett.toiletmap.entity.ToiletReport;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;

public interface ToiletReportRepository extends JpaRepository<ToiletReport, Long> {
    interface InboxItem {
        Long getId();
        Long getToiletId();
        String getMessage();
        String getReporterName();
        String getReporterUsername();
        String getTitle();
        String getRoadAddress();
        Integer getFloor();
        Instant getCreatedAt();
    }

    @Query("""
        select distinct r.toiletId from ToiletReport r
        where r.reporterId = :reporter and r.resolvedAt is null and r.toiletId in :ids
        """)
    java.util.Set<Long> pendingToiletIds(@Param("reporter") Long reporter, @Param("ids") List<Long> ids);

    long countByResolvedAtIsNull();
    boolean existsByToiletIdAndReporterIdAndResolvedAtIsNull(Long toiletId, Long reporterId);
    boolean existsByIdAndToiletIdAndResolvedAtIsNull(Long id, Long toiletId);

    @Query("""
        select r.id as id, r.toiletId as toiletId, r.message as message, r.createdAt as createdAt,
               concat(coalesce(u.lastName, ''), coalesce(u.firstName, '')) as reporterName,
               u.username as reporterUsername, p.title as title, p.roadAddress as roadAddress, t.floor as floor
        from ToiletReport r left join PlaceToilet t on t.id = r.toiletId left join t.place p
        left join Users u on u.idx = r.reporterId
        where r.resolvedAt is null order by r.id desc
        """)
    List<InboxItem> inbox(Pageable pageable);

    @Modifying
    @Query("update ToiletReport r set r.resolvedAt=:now where r.id=:id and r.toiletId=:toilet and r.resolvedAt is null")
    int resolve(@Param("id") Long id, @Param("toilet") Long toilet, @Param("now") Instant now);

    @Modifying
    @Query("update ToiletReport r set r.resolvedAt=:now where r.toiletId=:toilet and r.resolvedAt is null")
    int resolveDeleted(@Param("toilet") Long toilet, @Param("now") Instant now);
}
