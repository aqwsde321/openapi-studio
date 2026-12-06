package com.example.shop.controller;

import com.example.shop.ShopData;
import com.example.shop.auth.ApiException;
import com.example.shop.auth.CurrentUser;
import com.example.shop.dto.Customers.*;
import com.example.shop.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping("/api/customers")
@Tag(name = "고객")
@SecurityRequirement(name = "bearerAuth")
@Validated
public class CustomerController {
    private final ShopData data;

    public CustomerController(ShopData data) { this.data = data; }

    @Operation(summary = "고객 목록")
    @GetMapping
    public PageResponse<Customer> list(
        @Parameter(description = "이름·이메일 검색어") @RequestParam(required = false) String q,
        @RequestParam(required = false) Grade grade,
        @RequestParam(defaultValue = "0") @Min(0) int page,
        @RequestParam(defaultValue = "10") @Min(1) @Max(50) int size) {
        List<Customer> found = data.customers.values().stream()
            .filter(c -> q == null || (c.name() + c.email()).toLowerCase().contains(q.toLowerCase()))
            .filter(c -> grade == null || c.grade() == grade)
            .sorted(Comparator.comparing(Customer::id)).toList();
        return PageResponse.of(found, page, size);
    }

    @Operation(summary = "이메일로 고객 찾기", description = "목록 API의 `q` 검색으로 대체되었습니다.", deprecated = true)
    @Deprecated
    @GetMapping("/search")
    public Customer search(@RequestParam String email) {
        return data.customers.values().stream().filter(c -> c.email().equalsIgnoreCase(email)).findFirst().orElseThrow(() -> ApiException.notFound("고객"));
    }

    @Operation(summary = "고객 등록")
    @PostMapping
    public ResponseEntity<Customer> create(@Valid @RequestBody CustomerRequest request) {
        if (data.customers.values().stream().anyMatch(c -> c.email().equalsIgnoreCase(request.email()))) throw ApiException.conflict("이미 등록된 이메일입니다");
        String id = data.nextId("c");
        Customer customer = new Customer(id, request.name(), request.email(), request.phone(), request.grade() == null ? Grade.BASIC : request.grade(), Instant.now());
        data.customers.put(id, customer);
        return ResponseEntity.created(URI.create("/api/customers/" + id)).body(customer);
    }

    @Operation(summary = "고객 상세")
    @GetMapping("/{id}")
    public Customer get(@Parameter(example = "c-1") @PathVariable String id) { return find(id); }

    @Operation(summary = "고객 수정")
    @PutMapping("/{id}")
    public Customer update(@PathVariable String id, @Valid @RequestBody CustomerRequest request) {
        Customer old = find(id);
        Customer next = new Customer(id, request.name(), request.email(), request.phone(), request.grade() == null ? old.grade() : request.grade(), old.createdAt());
        data.customers.put(id, next);
        return next;
    }

    @Operation(summary = "고객 삭제", description = "관리자만 가능합니다. 일반 계정은 403을 받습니다.")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id, HttpServletRequest request) {
        CurrentUser.requireAdmin(request);
        find(id);
        data.customers.remove(id);
    }

    private Customer find(String id) {
        Customer customer = data.customers.get(id);
        if (customer == null) throw ApiException.notFound("고객");
        return customer;
    }
}
