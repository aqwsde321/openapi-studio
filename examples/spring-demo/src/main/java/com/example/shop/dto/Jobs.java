package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import java.time.Instant;

public final class Jobs {
    private Jobs() {}

    public enum ReportFormat { PDF, CSV, XLSX }
    public enum JobStatus { RUNNING, DONE, CANCELLED }

    @Schema(description = "리포트 생성 요청. 실제로 durationSeconds 만큼 걸립니다.")
    public record ReportRequest(
        @Min(1) @Max(30) @Schema(description = "작업에 걸리는 시간(초)", example = "8") int durationSeconds,
        @NotNull ReportFormat format) {}

    public record Job(
        @Schema(example = "j-1") String id,
        JobStatus status,
        @Schema(description = "진행률 0~100", minimum = "0", maximum = "100", example = "40") int progress,
        ReportFormat format, Instant startedAt,
        @Schema(nullable = true) Instant finishedAt,
        @Schema(description = "완료되면 결과 파일 주소", nullable = true, example = "/api/files/f-1/download") String resultUrl) {}
}
