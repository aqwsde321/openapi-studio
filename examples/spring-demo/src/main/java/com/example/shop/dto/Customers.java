package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import java.time.Instant;

public final class Customers {
    private Customers() {}

    public enum Grade { BASIC, SILVER, GOLD }

    public record Customer(
        @Schema(accessMode = Schema.AccessMode.READ_ONLY, example = "c-1") String id,
        @Schema(example = "홍길동") String name,
        @Schema(format = "email", example = "gildong@example.com") String email,
        @Schema(nullable = true, example = "010-1234-5678") String phone,
        Grade grade,
        @Schema(accessMode = Schema.AccessMode.READ_ONLY) Instant createdAt) {}

    public record CustomerRequest(
        @NotBlank @Size(max = 40) @Schema(example = "홍길동") String name,
        @NotBlank @Email @Schema(example = "gildong@example.com") String email,
        @Pattern(regexp = "^01[0-9]-\\d{3,4}-\\d{4}$", message = "010-0000-0000 형식이어야 합니다") @Schema(example = "010-1234-5678") String phone,
        Grade grade) {}
}
