package com.example.shop.dto;

import com.fasterxml.jackson.annotation.JsonSubTypes;
import com.fasterxml.jackson.annotation.JsonTypeInfo;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;

public final class Orders {
    private Orders() {}

    public enum OrderStatus { PENDING, PAID, SHIPPED, DELIVERED, CANCELLED }

    @Schema(description = "결제 수단. type 값에 따라 필요한 필드가 달라집니다.", discriminatorProperty = "type")
    @JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.EXISTING_PROPERTY, property = "type", visible = true)
    @JsonSubTypes({
        @JsonSubTypes.Type(value = CardPayment.class, name = "CARD"),
        @JsonSubTypes.Type(value = BankTransferPayment.class, name = "BANK_TRANSFER"),
        @JsonSubTypes.Type(value = PointPayment.class, name = "POINT")})
    public sealed interface PaymentRequest permits CardPayment, BankTransferPayment, PointPayment {
        String type();
    }

    public record CardPayment(
        @Schema(allowableValues = "CARD", example = "CARD") String type,
        @Pattern(regexp = "^\\d{16}$", message = "카드번호는 숫자 16자리입니다") @Schema(example = "4111111111111111") String cardNumber,
        @Min(0) @Max(12) @Schema(description = "할부 개월 (0 = 일시불)", example = "3") int installments) implements PaymentRequest {}

    public record BankTransferPayment(
        @Schema(allowableValues = "BANK_TRANSFER", example = "BANK_TRANSFER") String type,
        @NotBlank @Schema(example = "국민") String bank,
        @NotBlank @Schema(example = "홍길동") String accountHolder) implements PaymentRequest {}

    public record PointPayment(
        @Schema(allowableValues = "POINT", example = "POINT") String type,
        @Positive @Schema(example = "5000") long points) implements PaymentRequest {}

    public record OrderItemRequest(@NotBlank @Schema(example = "p-1") String productId, @Min(1) @Max(99) @Schema(example = "2") int quantity) {}

    @Schema(description = "주문 생성 요청")
    public record OrderRequest(
        @NotBlank @Schema(example = "c-1") String customerId,
        @NotEmpty @Valid List<@Valid OrderItemRequest> items,
        @NotNull @Valid @Schema(oneOf = {CardPayment.class, BankTransferPayment.class, PointPayment.class}, discriminatorProperty = "type") PaymentRequest payment,
        @Size(max = 200) @Schema(description = "배송 메모", nullable = true, example = "문 앞에 놓아주세요") String memo) {}

    public record OrderLine(String productId, String name, int quantity, long unitPrice) {}

    public record Order(
        @Schema(accessMode = Schema.AccessMode.READ_ONLY, example = "o-1") String id,
        String customerId, List<OrderLine> lines, long totalAmount, OrderStatus status,
        @Schema(oneOf = {CardPayment.class, BankTransferPayment.class, PointPayment.class}, discriminatorProperty = "type") PaymentRequest payment, String memo,
        @Schema(accessMode = Schema.AccessMode.READ_ONLY) Instant createdAt) {}

    public record StatusChange(@NotNull OrderStatus status) {}
}
