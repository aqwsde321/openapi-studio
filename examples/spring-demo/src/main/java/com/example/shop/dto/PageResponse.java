package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(description = "페이지 목록 응답")
public record PageResponse<T>(List<T> items, int page, int size, long totalItems, int totalPages) {
    public static <T> PageResponse<T> of(List<T> all, int page, int size) {
        int from = Math.min(all.size(), Math.max(0, page) * size);
        int to = Math.min(all.size(), from + size);
        return new PageResponse<>(all.subList(from, to), page, size, all.size(), (int) Math.ceil(all.size() / (double) size));
    }
}
