package com.razett.toiletmap.controller.place;

import com.razett.toiletmap.entity.ToiletReport;
import com.razett.toiletmap.model.LoginUser;
import com.razett.toiletmap.model.ToiletDTO;
import com.razett.toiletmap.repository.PlaceToiletRepository;
import com.razett.toiletmap.repository.ToiletReportRepository;
import com.razett.toiletmap.service.PlaceService;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/rest/reports")
@RequiredArgsConstructor
public class ReportController {
    private final ToiletReportRepository reports;
    private final PlaceToiletRepository toilets;
    private final PlaceService places;

    public record Submission(Long toiletId, String message) {}
    public record Target(Long id, Long toiletId) {}

    private boolean admin(LoginUser user) {
        return user != null && LoginUser.isAdmin(user.getUsersDTO().getIdx());
    }

    @PostMapping("/submit")
    @Transactional
    public ResponseEntity<Void> submit(@RequestBody Submission input, @AuthenticationPrincipal LoginUser user) {
        if (user == null || admin(user) || user.getUsersDTO().getIdx() == null) return ResponseEntity.status(403).build();
        if (input.toiletId() == null || input.message() == null || input.message().isBlank()
                || input.message().length() > 512) return ResponseEntity.badRequest().build();
        Long reporterId = user.getUsersDTO().getIdx();
        // Serialize simultaneous submissions before checking the pending reports.
        if (toilets.lockForReport(input.toiletId()).isEmpty()) return ResponseEntity.notFound().build();
        if (reports.existsByToiletIdAndReporterIdAndResolvedAtIsNull(input.toiletId(), reporterId))
            return ResponseEntity.status(409).build();
        reports.save(new ToiletReport(input.toiletId(), reporterId, input.message().strip()));
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/pending")
    public ResponseEntity<Boolean> pending(@RequestBody Target target, @AuthenticationPrincipal LoginUser user) {
        if (user == null || admin(user) || user.getUsersDTO().getIdx() == null) return ResponseEntity.status(403).build();
        if (target.toiletId() == null) return ResponseEntity.badRequest().build();
        return ResponseEntity.ok(reports.existsByToiletIdAndReporterIdAndResolvedAtIsNull(
                target.toiletId(), user.getUsersDTO().getIdx()));
    }

    @PostMapping("/count")
    public ResponseEntity<Long> count(@AuthenticationPrincipal LoginUser user) {
        if (!admin(user)) return ResponseEntity.status(403).build();
        return ResponseEntity.ok(reports.countByResolvedAtIsNull());
    }

    public record Alert(Long id, Long toiletId, String message, String title, String roadAddress,
                        Integer floor, long createdAt, String reporterName, String reporterUsername) {}

    @PostMapping("/inbox")
    public ResponseEntity<List<Alert>> inbox(
            @RequestParam(defaultValue = "0", name = "page") int page, @AuthenticationPrincipal LoginUser user) {
        if (!admin(user)) return ResponseEntity.status(403).build();
        if (page < 0) return ResponseEntity.badRequest().build();
        return ResponseEntity.ok(reports.inbox(PageRequest.of(page, 20)).stream()
                .map(r -> new Alert(r.getId(), r.getToiletId(), r.getMessage(), r.getTitle(),
                        r.getRoadAddress(), r.getFloor(), r.getCreatedAt().toEpochMilli(),
                        r.getReporterName(), r.getReporterUsername())).toList());
    }

    @PostMapping("/entry")
    public ResponseEntity<ToiletDTO> entry(@RequestBody Target target, @AuthenticationPrincipal LoginUser user) {
        if (!admin(user)) return ResponseEntity.status(403).build();
        if (target.id() == null || target.toiletId() == null) return ResponseEntity.badRequest().build();
        if (!reports.existsByIdAndToiletIdAndResolvedAtIsNull(target.id(), target.toiletId()))
            return ResponseEntity.notFound().build();
        return ResponseEntity.of(places.reportEntry(target.toiletId(), user.getUsersDTO().getIdx()));
    }

    @PostMapping("/resolve")
    @Transactional
    public ResponseEntity<Void> resolve(@RequestBody Target target, @AuthenticationPrincipal LoginUser user) {
        if (!admin(user)) return ResponseEntity.status(403).build();
        return reports.resolve(target.id(), target.toiletId(), Instant.now()) == 1
                ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }
}
