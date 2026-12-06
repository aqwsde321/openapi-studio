package com.example.shop;

import com.example.shop.dto.Catalog.*;
import com.example.shop.dto.Customers.*;
import com.example.shop.dto.Files.FileInfo;
import com.example.shop.dto.Jobs.*;
import com.example.shop.dto.Orders.Order;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/** In-memory stores with a little seed data. Restarting the app resets everything. */
@Component
public class ShopData {
    public final Map<String, Product> products = new ConcurrentHashMap<>();
    public final Map<String, List<Review>> reviews = new ConcurrentHashMap<>();
    public final Map<String, Customer> customers = new ConcurrentHashMap<>();
    public final Map<String, Order> orders = new ConcurrentHashMap<>();
    public final Map<String, FileInfo> files = new ConcurrentHashMap<>();
    public final Map<String, byte[]> fileBytes = new ConcurrentHashMap<>();
    public final Map<String, JobRecord> jobs = new ConcurrentHashMap<>();
    private final Map<String, AtomicInteger> sequences = new ConcurrentHashMap<>();

    /** A job's progress is derived from the clock, so polling needs no background thread. */
    public record JobRecord(String id, ReportFormat format, Instant startedAt, int durationSeconds, boolean cancelled) {}

    public String nextId(String prefix) { return prefix + "-" + sequences.computeIfAbsent(prefix, key -> new AtomicInteger()).incrementAndGet(); }

    public ShopData() {
        String[][] seed = {
            {"클린 코드", "BOOK", "33000"}, {"리팩터링", "BOOK", "38000"}, {"이펙티브 자바", "BOOK", "36000"}, {"도메인 주도 설계", "BOOK", "42000"},
            {"무선 키보드", "ELECTRONICS", "59000"}, {"모니터 암", "ELECTRONICS", "89000"}, {"USB-C 허브", "ELECTRONICS", "45000"},
            {"드립 커피 세트", "FOOD", "24000"}, {"견과류 선물세트", "FOOD", "31000"}, {"올리브 오일", "FOOD", "18000"},
            {"후드 집업", "FASHION", "52000"}, {"러닝화", "FASHION", "98000"}};
        for (String[] row : seed) {
            String id = nextId("p");
            products.put(id, new Product(id, row[0], row[0] + " 상세 설명입니다.", Long.parseLong(row[2]), Category.valueOf(row[1]), 100, false, List.of("데모"), Instant.now()));
        }
        String[][] people = {{"홍길동", "gildong@example.com", "010-1234-5678", "GOLD"}, {"김영희", "younghee@example.com", "010-2222-3333", "SILVER"}, {"이철수", "chulsoo@example.com", null, "BASIC"}};
        for (String[] person : people) {
            String id = nextId("c");
            customers.put(id, new Customer(id, person[0], person[1], person[2], Grade.valueOf(person[3]), Instant.now()));
        }
        String review = nextId("r");
        reviews.put("p-1", new java.util.concurrent.CopyOnWriteArrayList<>(List.of(new Review(review, "p-1", "데모 사용자", 5, "개발자라면 한 번은 읽어볼 책", Instant.now()))));
    }
}
