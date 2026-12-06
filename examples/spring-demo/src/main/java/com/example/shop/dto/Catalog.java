package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class Catalog {
    private Catalog() {}

    public enum Category { BOOK, FOOD, ELECTRONICS, FASHION }
    public enum ProductSort { NAME_ASC, PRICE_ASC, PRICE_DESC, NEWEST }

    @Schema(description = "판매 상품")
    public record Product(
        @Schema(accessMode = Schema.AccessMode.READ_ONLY, example = "p-1") String id,
        @Schema(example = "클린 코드") String name,
        @Schema(description = "상세 설명 (없을 수 있음)", nullable = true) String description,
        @Schema(description = "원 단위 가격", example = "33000") long price,
        Category category,
        @Schema(description = "재고 수량", example = "120") int stock,
        @Schema(description = "단종 여부", defaultValue = "false") boolean discontinued,
        @Schema(example = "[\"베스트셀러\", \"개발\"]") List<String> tags,
        @Schema(accessMode = Schema.AccessMode.READ_ONLY) Instant createdAt) {}

    @Schema(description = "상품 등록·수정 요청")
    public record ProductRequest(
        @NotBlank @Size(max = 80) @Schema(example = "새 상품") String name,
        @Size(max = 500) String description,
        @Positive @Schema(description = "0보다 커야 합니다", example = "12000") long price,
        @NotNull Category category,
        @Min(0) @Schema(example = "10") int stock,
        List<@NotBlank String> tags) {}

    public record StockChange(@Schema(description = "증감량. 음수는 차감", example = "-3") int delta) {}

    public record Review(
        @Schema(accessMode = Schema.AccessMode.READ_ONLY, example = "r-1") String id,
        String productId, String author,
        @Schema(minimum = "1", maximum = "5", example = "5") int rating,
        String comment,
        @Schema(accessMode = Schema.AccessMode.READ_ONLY) Instant createdAt) {}

    public record ReviewRequest(
        @Min(1) @Max(5) @Schema(example = "5") int rating,
        @Size(max = 300) @Schema(example = "만족합니다") String comment) {}
}
