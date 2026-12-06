package com.example.shop.controller;

import com.example.shop.ShopData;
import com.example.shop.auth.ApiException;
import com.example.shop.dto.Catalog.*;
import com.example.shop.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping("/api/products")
@Tag(name = "상품")
@SecurityRequirement(name = "bearerAuth")
@Validated
public class ProductController {
    private final ShopData data;

    public ProductController(ShopData data) { this.data = data; }

    @Operation(summary = "상품 목록", description = "검색어·분류·가격·재고로 거르고 정렬해서 페이지 단위로 돌려줍니다.")
    @GetMapping
    public PageResponse<Product> list(
        @Parameter(description = "이름·설명 검색어", example = "코드") @RequestParam(required = false) String q,
        @Parameter(description = "분류") @RequestParam(required = false) Category category,
        @Parameter(description = "최소 가격") @RequestParam(required = false) @Min(0) Long minPrice,
        @Parameter(description = "최대 가격") @RequestParam(required = false) @Min(0) Long maxPrice,
        @Parameter(description = "재고 있는 상품만") @RequestParam(defaultValue = "false") boolean inStock,
        @Parameter(description = "정렬") @RequestParam(defaultValue = "NEWEST") ProductSort sort,
        @Parameter(description = "0부터 시작") @RequestParam(defaultValue = "0") @Min(0) int page,
        @Parameter(description = "페이지 크기") @RequestParam(defaultValue = "10") @Min(1) @Max(50) int size) {
        List<Product> found = new ArrayList<>(data.products.values().stream()
            .filter(p -> q == null || (p.name() + p.description()).toLowerCase().contains(q.toLowerCase()))
            .filter(p -> category == null || p.category() == category)
            .filter(p -> minPrice == null || p.price() >= minPrice)
            .filter(p -> maxPrice == null || p.price() <= maxPrice)
            .filter(p -> !inStock || p.stock() > 0).toList());
        Comparator<Product> order = switch (sort) {
            case NAME_ASC -> Comparator.comparing(Product::name);
            case PRICE_ASC -> Comparator.comparingLong(Product::price);
            case PRICE_DESC -> Comparator.comparingLong(Product::price).reversed();
            case NEWEST -> Comparator.comparing(Product::createdAt).reversed().thenComparing(Product::id);
        };
        found.sort(order.thenComparing(Product::id));
        return PageResponse.of(found, page, size);
    }

    @Operation(summary = "상품 CSV 내보내기", description = "전체 상품을 CSV 파일로 내려받습니다.")
    @ApiResponse(responseCode = "200", description = "CSV", content = @Content(mediaType = "text/csv",
        schema = @Schema(type = "string"), examples = @ExampleObject(value = "id,name,price\np-1,클린 코드,33000")))
    @GetMapping(value = "/export", produces = "text/csv")
    public ResponseEntity<String> export() {
        StringBuilder csv = new StringBuilder("id,name,category,price,stock\n");
        data.products.values().stream().sorted(Comparator.comparing(Product::id)).forEach(p ->
            csv.append(p.id()).append(',').append(p.name()).append(',').append(p.category()).append(',').append(p.price()).append(',').append(p.stock()).append('\n'));
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"products.csv\"").contentType(MediaType.parseMediaType("text/csv")).body(csv.toString());
    }

    @Operation(summary = "상품 등록")
    @ApiResponse(responseCode = "201", description = "등록됨. Location 헤더에 상세 주소가 담깁니다.")
    @ApiResponse(responseCode = "400", description = "검증 실패")
    @PostMapping
    public ResponseEntity<Product> create(@Valid @RequestBody ProductRequest request) {
        String id = data.nextId("p");
        Product product = new Product(id, request.name(), request.description(), request.price(), request.category(), request.stock(), false,
            request.tags() == null ? List.of() : request.tags(), Instant.now());
        data.products.put(id, product);
        return ResponseEntity.created(URI.create("/api/products/" + id)).body(product);
    }

    @Operation(summary = "상품 상세")
    @ApiResponse(responseCode = "404", description = "없는 상품")
    @GetMapping("/{id}")
    public Product get(@Parameter(example = "p-1") @PathVariable String id) { return find(id); }

    @Operation(summary = "상품 수정", description = "전체를 교체합니다. 일부만 바꾸려면 재고 API를 사용하세요.")
    @PutMapping("/{id}")
    public Product update(@PathVariable String id, @Valid @RequestBody ProductRequest request) {
        Product old = find(id);
        Product next = new Product(id, request.name(), request.description(), request.price(), request.category(), request.stock(), old.discontinued(),
            request.tags() == null ? List.of() : request.tags(), old.createdAt());
        data.products.put(id, next);
        return next;
    }

    @Operation(summary = "재고 증감", description = "재고가 0 아래로 내려가면 409를 돌려줍니다.")
    @ApiResponse(responseCode = "409", description = "재고 부족")
    @PatchMapping("/{id}/stock")
    public Product changeStock(@PathVariable String id, @RequestBody StockChange change) {
        Product old = find(id);
        int stock = old.stock() + change.delta();
        if (stock < 0) throw ApiException.conflict("재고가 부족합니다 (현재 " + old.stock() + "개)");
        Product next = new Product(id, old.name(), old.description(), old.price(), old.category(), stock, old.discontinued(), old.tags(), old.createdAt());
        data.products.put(id, next);
        return next;
    }

    @Operation(summary = "상품 삭제")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) { find(id); data.products.remove(id); }

    @Operation(summary = "리뷰 목록")
    @GetMapping("/{id}/reviews")
    public List<Review> reviews(@PathVariable String id) { find(id); return data.reviews.getOrDefault(id, List.of()); }

    @Operation(summary = "리뷰 작성")
    @PostMapping("/{id}/reviews")
    @ResponseStatus(HttpStatus.CREATED)
    public Review addReview(@PathVariable String id, @Valid @RequestBody ReviewRequest request, jakarta.servlet.http.HttpServletRequest http) {
        find(id);
        Review review = new Review(data.nextId("r"), id, com.example.shop.auth.CurrentUser.of(http).displayName(), request.rating(), request.comment(), Instant.now());
        data.reviews.computeIfAbsent(id, key -> new java.util.concurrent.CopyOnWriteArrayList<>()).add(review);
        return review;
    }

    private Product find(String id) {
        Product product = data.products.get(id);
        if (product == null) throw ApiException.notFound("상품");
        return product;
    }
}
