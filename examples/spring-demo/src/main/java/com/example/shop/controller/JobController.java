package com.example.shop.controller;

import com.example.shop.ShopData;
import com.example.shop.ShopData.JobRecord;
import com.example.shop.auth.ApiException;
import com.example.shop.dto.Jobs.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.time.Instant;

@RestController
@RequestMapping("/api/jobs")
@Tag(name = "오래 걸리는 작업")
@SecurityRequirement(name = "bearerAuth")
public class JobController {
    private final ShopData data;

    public JobController(ShopData data) { this.data = data; }

    @Operation(summary = "리포트 생성 시작", description = "바로 202를 돌려주고 작업은 `durationSeconds` 동안 진행됩니다. `GET /api/jobs/{id}`로 진행률을 확인하세요.")
    @ApiResponse(responseCode = "202", description = "작업이 시작됨")
    @PostMapping("/reports")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Job start(@Valid @RequestBody ReportRequest request) {
        JobRecord record = new JobRecord(data.nextId("j"), request.format(), Instant.now(), request.durationSeconds(), false);
        data.jobs.put(record.id(), record);
        return view(record);
    }

    @Operation(summary = "작업 진행률", description = "진행률은 경과 시간으로 계산됩니다. 100%가 되면 `DONE`이고 `resultUrl`이 채워집니다.")
    @GetMapping("/{id}")
    public Job get(@PathVariable String id) { return view(find(id)); }

    @Operation(summary = "작업 취소")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable String id) {
        JobRecord record = find(id);
        data.jobs.put(id, new JobRecord(id, record.format(), record.startedAt(), record.durationSeconds(), true));
    }

    private JobRecord find(String id) {
        JobRecord record = data.jobs.get(id);
        if (record == null) throw ApiException.notFound("작업");
        return record;
    }

    private Job view(JobRecord r) {
        double elapsed = Duration.between(r.startedAt(), Instant.now()).toMillis() / 1000.0;
        int progress = (int) Math.min(100, Math.round(elapsed / r.durationSeconds() * 100));
        if (r.cancelled()) return new Job(r.id(), JobStatus.CANCELLED, progress, r.format(), r.startedAt(), Instant.now(), null);
        if (progress >= 100) return new Job(r.id(), JobStatus.DONE, 100, r.format(), r.startedAt(), r.startedAt().plusSeconds(r.durationSeconds()), "/api/products/export");
        return new Job(r.id(), JobStatus.RUNNING, progress, r.format(), r.startedAt(), null, null);
    }
}
