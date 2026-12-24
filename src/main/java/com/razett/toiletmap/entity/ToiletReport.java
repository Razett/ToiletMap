package com.razett.toiletmap.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;

@Entity
@Table(name = "toilet_report", indexes = {
        @Index(name = "report_inbox", columnList = "resolved_at,id"),
        @Index(name = "report_toilet", columnList = "toilet_id")
})
@Getter
@NoArgsConstructor
public class ToiletReport {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "toilet_id", nullable = false)
    private Long toiletId;
    @Column(nullable = false)
    private Long reporterId;
    @Column(nullable = false, length = 512)
    private String message;
    @Column(nullable = false)
    private Instant createdAt;
    @Column(name = "resolved_at")
    private Instant resolvedAt;

    public ToiletReport(Long toiletId, Long reporterId, String message) {
        this.toiletId = toiletId;
        this.reporterId = reporterId;
        this.message = message;
        this.createdAt = Instant.now();
    }
}
