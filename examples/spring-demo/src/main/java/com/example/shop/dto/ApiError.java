package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "모든 오류 응답의 공통 형식")
public record ApiError(
    @Schema(example = "400") int status,
    @Schema(example = "요청값을 확인하세요") String message,
    @Schema(description = "필드별 검증 오류 (검증 실패일 때만)") List<FieldIssue> errors) {

    public ApiError(int status, String message) { this(status, message, null); }

    public record FieldIssue(@Schema(example = "price") String field, @Schema(example = "0보다 커야 합니다") String message) {}
}
