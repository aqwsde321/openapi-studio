package com.example.shop.controller;

import com.example.shop.ShopData;
import com.example.shop.auth.ApiException;
import com.example.shop.auth.CurrentUser;
import com.example.shop.dto.Catalog.Product;
import com.example.shop.dto.Orders.*;
import com.example.shop.dto.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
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
import java.util.UUID;

@RestController
@RequestMapping("/api/orders")
@Tag(name = "주문")
@SecurityRequirement(name = "bearerAuth")
@Validated
public class OrderController {
    private final ShopData data;

    public OrderController(ShopData data) { this.data = data; }

    @Operation(summary = "주문 생성", description = """
        상품을 담고 결제 수단을 고릅니다.

        - `CARD`: 바로 결제되어 `PAID`
        - `POINT`: 바로 결제되어 `PAID`
        - `BANK_TRANSFER`: 입금 대기 `PENDING`

        재고가 모자라면 409를 돌려줍니다.""")
    @ApiResponse(responseCode = "201", description = "생성됨")
    @ApiResponse(responseCode = "409", description = "재고 부족")
    @PostMapping
    public ResponseEntity<Order> create(@Valid @RequestBody OrderRequest request) {
        if (!data.customers.containsKey(request.customerId())) throw ApiException.notFound("고객");
        List<OrderLine> lines = request.items().stream().map(item -> {
            Product product = data.products.get(item.productId());
            if (product == null) throw ApiException.notFound("상품 " + item.productId());
            if (product.stock() < item.quantity()) throw ApiException.conflict(product.name() + " 재고가 부족합니다");
            return new OrderLine(product.id(), product.name(), item.quantity(), product.price());
        }).toList();
        lines.forEach(line -> data.products.computeIfPresent(line.productId(), (key, p) ->
            new Product(p.id(), p.name(), p.description(), p.price(), p.category(), p.stock() - line.quantity(), p.discontinued(), p.tags(), p.createdAt())));
        long total = lines.stream().mapToLong(l -> l.unitPrice() * l.quantity()).sum();
        PaymentRequest payment = mask(request.payment());
        OrderStatus status = request.payment() instanceof BankTransferPayment ? OrderStatus.PENDING : OrderStatus.PAID;
        Order order = new Order(data.nextId("o"), request.customerId(), lines, total, status, payment, request.memo(), Instant.now());
        data.orders.put(order.id(), order);
        return ResponseEntity.created(URI.create("/api/orders/" + order.id())).body(order);
    }

    @Operation(summary = "주문 목록")
    @GetMapping
    public ResponseEntity<PageResponse<Order>> list(
        @RequestParam(required = false) OrderStatus status,
        @RequestParam(required = false) String customerId,
        @Parameter(in = ParameterIn.HEADER, description = "추적용 요청 ID. 응답 헤더에 그대로 돌려줍니다.", example = "req-1234") @RequestHeader(value = "X-Request-Id", required = false) String requestId,
        @RequestParam(defaultValue = "0") @Min(0) int page,
        @RequestParam(defaultValue = "10") @Min(1) @Max(50) int size) {
        List<Order> found = data.orders.values().stream()
            .filter(o -> status == null || o.status() == status)
            .filter(o -> customerId == null || o.customerId().equals(customerId))
            .sorted(Comparator.comparing(Order::createdAt).reversed().thenComparing(Order::id)).toList();
        return ResponseEntity.ok().header("X-Request-Id", requestId == null ? UUID.randomUUID().toString() : requestId).body(PageResponse.of(found, page, size));
    }

    @Operation(summary = "주문 상세")
    @GetMapping("/{id}")
    public Order get(@Parameter(example = "o-1") @PathVariable String id) { return find(id); }

    @Operation(summary = "주문 취소", description = "결제 전·후 모두 취소할 수 있지만 배송이 시작되면 409입니다. 재고는 되돌립니다.")
    @ApiResponse(responseCode = "409", description = "이미 취소되었거나 배송이 시작됨")
    @PostMapping("/{id}/cancel")
    public Order cancel(@PathVariable String id) {
        Order order = find(id);
        if (order.status() == OrderStatus.CANCELLED) throw ApiException.conflict("이미 취소된 주문입니다");
        if (order.status() == OrderStatus.SHIPPED || order.status() == OrderStatus.DELIVERED) throw ApiException.conflict("배송이 시작된 주문은 취소할 수 없습니다");
        order.lines().forEach(line -> data.products.computeIfPresent(line.productId(), (key, p) ->
            new Product(p.id(), p.name(), p.description(), p.price(), p.category(), p.stock() + line.quantity(), p.discontinued(), p.tags(), p.createdAt())));
        return save(order, OrderStatus.CANCELLED);
    }

    @Operation(summary = "주문 상태 변경", description = "관리자만 가능합니다.")
    @ApiResponse(responseCode = "403", description = "관리자가 아님")
    @PatchMapping("/{id}/status")
    public Order changeStatus(@PathVariable String id, @Valid @RequestBody StatusChange change, HttpServletRequest request) {
        CurrentUser.requireAdmin(request);
        return save(find(id), change.status());
    }

    @Operation(summary = "명세서(텍스트)", description = "주문 내역을 일반 텍스트로 돌려줍니다.")
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "text/plain", schema = @Schema(type = "string")))
    @GetMapping(value = "/{id}/invoice", produces = "text/plain;charset=UTF-8")
    public String invoice(@PathVariable String id) {
        Order order = find(id);
        StringBuilder text = new StringBuilder("주문 ").append(order.id()).append(" · ").append(order.status()).append('\n');
        order.lines().forEach(l -> text.append("- ").append(l.name()).append(" x").append(l.quantity()).append(" = ").append(l.unitPrice() * l.quantity()).append('\n'));
        return text.append("합계 ").append(order.totalAmount()).append("원").toString();
    }

    private Order find(String id) {
        Order order = data.orders.get(id);
        if (order == null) throw ApiException.notFound("주문");
        return order;
    }

    private Order save(Order order, OrderStatus status) {
        Order next = new Order(order.id(), order.customerId(), order.lines(), order.totalAmount(), status, order.payment(), order.memo(), order.createdAt());
        data.orders.put(order.id(), next);
        return next;
    }

    /** Card numbers are never echoed back in full. */
    private static PaymentRequest mask(PaymentRequest payment) {
        if (payment instanceof CardPayment card) return new CardPayment(card.type(), "************" + card.cardNumber().substring(12), card.installments());
        return payment;
    }
}
