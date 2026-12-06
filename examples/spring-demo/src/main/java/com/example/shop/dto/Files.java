package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.time.Instant;
import java.util.List;

public final class Files {
    private Files() {}

    public record FileInfo(
        @Schema(example = "f-1") String id, @Schema(example = "memo.txt") String filename,
        @Schema(example = "text/plain") String contentType, long size,
        @Schema(nullable = true) String description, List<String> tags, Instant uploadedAt) {}
}
