package com.example.shop.config;

import io.swagger.v3.oas.annotations.OpenAPIDefinition;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.info.Contact;
import io.swagger.v3.oas.annotations.info.Info;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.annotations.servers.Server;
import io.swagger.v3.oas.annotations.servers.ServerVariable;
import io.swagger.v3.oas.annotations.tags.Tag;
import io.swagger.v3.oas.models.media.Content;
import io.swagger.v3.oas.models.media.MediaType;
import io.swagger.v3.oas.models.media.Schema;
import io.swagger.v3.oas.models.responses.ApiResponse;
import io.swagger.v3.oas.models.media.ComposedSchema;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springdoc.core.customizers.OperationCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
@OpenAPIDefinition(
    info = @Info(title = "Shop Demo API", version = "1.0.0",
        contact = @Contact(name = "OpenAPI Studio 데모"),
        description = """
            OpenAPI Studio를 시험하기 위한 **쇼핑몰 데모 백엔드**입니다. 모든 데이터는 메모리에만 있고 재시작하면 처음으로 돌아갑니다.

            ## 시작하기
            1. `POST /api/auth/login`으로 로그인합니다. 데모 계정은 `demo` / `demo1234` 입니다.
            2. 응답의 `accessToken`을 **Authorize**에 연결합니다.
            3. 상품 조회 → 주문 → 결제 순서로 호출해 봅니다.

            <details><summary>추천 호출 순서</summary>

            ```mermaid
            flowchart LR
              A[로그인] --> B[상품 조회]
              B --> C[주문 생성]
              C --> D{결제 수단}
              D -->|CARD| E[결제 완료]
              D -->|BANK_TRANSFER| F[입금 대기]
              D -->|POINT| E
            ```

            </details>

            | 구분 | 설명 |
            |---|---|
            | 인증 | Bearer 토큰, 1시간 유효 |
            | 오류 | 모든 오류는 `ApiError` 형식 |
            | 오래 걸리는 작업 | `/api/jobs/reports`, `/api/system/slow` |
            """),
    servers = {
        @Server(url = "http://localhost:8080", description = "로컬"),
        @Server(url = "http://{host}:{port}", description = "직접 지정", variables = {
            @ServerVariable(name = "host", defaultValue = "127.0.0.1"),
            @ServerVariable(name = "port", defaultValue = "8080", allowableValues = {"8080", "8081"})}),
        @Server(url = "https://staging.shop.example.com", description = "스테이징 (접속 불가 예시)")},
    tags = {
        @Tag(name = "인증", description = """
            로그인·토큰 갱신·내 정보. 토큰은 메모리에 저장되며 1시간 뒤 만료됩니다.

            <details><summary>로그인 시퀀스</summary>

            ```mermaid
            sequenceDiagram
              actor C as 클라이언트
              participant A as AuthController
              participant S as AuthService
              C->>A: POST /api/auth/login
              A->>S: 계정 확인
              alt 계정 일치
                S-->>A: 토큰 발급
                A-->>C: 200 accessToken + Set-Cookie
              else 불일치
                A-->>C: 401 ApiError
              end
              C->>A: GET /api/auth/me (Bearer)
              A-->>C: 200 UserInfo
            ```

            </details>

            <details><summary>토큰 상태</summary>

            ```mermaid
            stateDiagram-v2
              [*] --> 유효: 로그인·갱신
              유효 --> 만료: 1시간 경과
              유효 --> 폐기: 로그아웃
              만료 --> [*]
              폐기 --> [*]
            ```

            </details>"""),
        @Tag(name = "상품", description = """
            상품 조회·등록·수정·재고·리뷰.

            <details><summary>상품 조회 흐름</summary>

            ```mermaid
            flowchart LR
              A[GET /api/products] --> B["필터: q·category·가격·inStock"]
              B --> C["정렬: sort"]
              C --> D["페이지: page·size"]
              D --> E[PageResponse]
            ```

            </details>

            <details><summary>재고 상태</summary>

            ```mermaid
            stateDiagram-v2
              [*] --> 재고있음: 등록 (stock > 0)
              재고있음 --> 재고있음: PATCH stock (결과 > 0)
              재고있음 --> 품절: PATCH stock (결과 = 0)
              품절 --> 재고있음: PATCH stock (+)
              품절 --> 품절: PATCH stock (-) → 409
              재고있음 --> [*]: DELETE
              품절 --> [*]: DELETE
            ```

            </details>"""),
        @Tag(name = "고객", description = """
            고객 관리. 이메일은 중복될 수 없고, 삭제는 관리자만 할 수 있습니다.

            <details><summary>고객 등록·삭제 시퀀스</summary>

            ```mermaid
            sequenceDiagram
              actor C as 클라이언트
              participant K as CustomerController
              C->>K: POST /api/customers
              alt 이메일 중복
                K-->>C: 409 ApiError
              else 검증 실패
                K-->>C: 400 errors[]
              else 정상
                K-->>C: 201 + Location
              end
              C->>K: DELETE /api/customers/{id}
              alt 일반 계정
                K-->>C: 403
              else 관리자
                K-->>C: 204
              end
            ```

            </details>"""),
        @Tag(name = "주문", description = """
            주문 생성과 상태 변경. 결제 수단은 `type`에 따라 달라집니다.

            <details><summary>주문 생성 시퀀스</summary>

            ```mermaid
            sequenceDiagram
              actor C as 클라이언트
              participant O as OrderController
              participant P as 상품 재고
              C->>O: POST /api/orders
              O->>P: 상품·재고 확인
              alt 재고 부족
                O-->>C: 409
              else 정상
                O->>P: 재고 차감
                O-->>C: 201 Order (카드번호는 마스킹)
              end
            ```

            </details>

            <details><summary>주문 상태</summary>

            ```mermaid
            stateDiagram-v2
              [*] --> PENDING: BANK_TRANSFER
              [*] --> PAID: CARD · POINT
              PENDING --> PAID: 관리자가 상태 변경
              PAID --> SHIPPED: 관리자
              SHIPPED --> DELIVERED: 관리자
              PENDING --> CANCELLED: cancel (재고 복구)
              PAID --> CANCELLED: cancel (재고 복구)
              SHIPPED --> SHIPPED: cancel → 409
              CANCELLED --> CANCELLED: cancel → 409
            ```

            </details>"""),
        @Tag(name = "파일", description = """
            파일 업로드·다운로드 (multipart, 5MB 이하).

            <details><summary>파일 업로드·다운로드 시퀀스</summary>

            ```mermaid
            sequenceDiagram
              actor C as 클라이언트
              participant F as FileController
              C->>F: POST /api/files (file, description, tags)
              alt 5MB 초과
                F-->>C: 413
              else file 없음
                F-->>C: 400
              else 정상
                F-->>C: 201 FileInfo
              end
              C->>F: GET /api/files/{id}/download
              F-->>C: 200 octet-stream + Content-Disposition
            ```

            </details>"""),
        @Tag(name = "오래 걸리는 작업", description = """
            시간이 걸리는 요청과 진행률 조회. 진행률은 경과 시간으로 계산합니다.

            <details><summary>리포트 작업 시퀀스</summary>

            ```mermaid
            sequenceDiagram
              actor C as 클라이언트
              participant J as JobController
              C->>J: POST /api/jobs/reports (durationSeconds)
              J-->>C: 202 RUNNING 0%
              loop 진행률 확인
                C->>J: GET /api/jobs/{id}
                J-->>C: RUNNING n%
              end
              J-->>C: DONE 100% + resultUrl
            ```

            </details>

            <details><summary>작업 상태</summary>

            ```mermaid
            stateDiagram-v2
              [*] --> RUNNING: 시작
              RUNNING --> DONE: 경과 시간 ≥ durationSeconds
              RUNNING --> CANCELLED: DELETE
              DONE --> [*]
              CANCELLED --> [*]
            ```

            </details>"""),
        @Tag(name = "시스템", description = """
            헤더·쿠키·지연·상태 코드 시험용.

            <details><summary>시스템 시험 시퀀스</summary>

            ```mermaid
            sequenceDiagram
              actor C as 클라이언트
              participant S as SystemController
              C->>S: GET /api/system/slow?seconds=5
              Note over S: 5초 대기
              S-->>C: 200 waitedSeconds
              C->>S: GET /api/system/status/418
              S-->>C: 418 ApiError
              C->>S: GET /api/system/headers (X-Trace-Id, Cookie theme)
              S-->>C: 받은 값 그대로
            ```

            </details>""")})
@SecurityScheme(name = "bearerAuth", type = SecuritySchemeType.HTTP, scheme = "bearer", bearerFormat = "UUID",
    description = "로그인 응답의 accessToken")
public class OpenApiConfig {

    /** Every protected operation can answer 401 with the shared error body. */
    @Bean
    OperationCustomizer unauthorizedResponse() {
        return (operation, handlerMethod) -> {
            if (operation.getSecurity() != null && operation.getSecurity().isEmpty()) return operation;
            operation.getResponses().addApiResponse("401", new ApiResponse().description("로그인이 필요하거나 토큰이 만료됨")
                .content(new Content().addMediaType("application/json", new MediaType().schema(new Schema<>().$ref("#/components/schemas/ApiError")))));
            return operation;
        };
    }

    /** The shared ApiError schema carries one example; each error response shows its own status code instead. */
    @Bean
    OpenApiCustomizer errorExamples() {
        return openApi -> {
            if (openApi.getPaths() == null) return;
            openApi.getPaths().values().forEach(path -> path.readOperations().forEach(operation -> {
                if (operation.getResponses() == null) return;
                operation.getResponses().forEach((code, response) -> {
                    if (!code.matches("[45]\\d\\d")) return;
                    // springdoc copies the success type into error responses that declare no body; every error is an ApiError.
                    MediaType json = response.getContent() == null ? null : response.getContent().get("application/json");
                    if (json == null || json.getSchema() == null || json.getSchema().get$ref() == null || !json.getSchema().get$ref().endsWith("/ApiError")) {
                        json = new MediaType().schema(new Schema<>().$ref("#/components/schemas/ApiError"));
                        response.setContent(new Content().addMediaType("application/json", json));
                    }
                    String message = switch (code) {
                        case "400" -> "요청값을 확인하세요";
                        case "401" -> "로그인이 필요합니다";
                        case "403" -> "권한이 없습니다";
                        case "404" -> "찾을 수 없습니다";
                        case "409" -> "이미 존재합니다";
                        default -> "요청을 처리하지 못했습니다";
                    };
                    var example = new java.util.LinkedHashMap<String, Object>();
                    example.put("status", Integer.parseInt(code));
                    example.put("message", message);
                    if (code.equals("400")) example.put("errors", java.util.List.of(java.util.Map.of("field", "price", "message", "0보다 커야 합니다")));
                    json.setExample(example);
                });
            }));
        };
    }

    /**
     * springdoc models a sealed hierarchy as subtype = allOf[base, own fields] while base = oneOf[subtypes], a cycle that
     * Swagger UI cannot resolve. Each payment type becomes a plain object, and the base keeps only the oneOf choice.
     */
    @Bean
    OpenApiCustomizer flattenPaymentTypes() {
        return openApi -> {
            var schemas = openApi.getComponents().getSchemas();
            for (String name : new String[] {"CardPayment", "BankTransferPayment", "PointPayment"}) {
                if (schemas.get(name) instanceof ComposedSchema composed && composed.getAllOf() != null && composed.getAllOf().size() > 1)
                    schemas.put(name, composed.getAllOf().get(composed.getAllOf().size() - 1));
            }
            var choice = new ComposedSchema();
            choice.setDescription("결제 수단. type 값에 따라 필요한 필드가 달라집니다.");
            for (String name : new String[] {"CardPayment", "BankTransferPayment", "PointPayment"})
                choice.addOneOfItem(new io.swagger.v3.oas.models.media.Schema<>().$ref("#/components/schemas/" + name));
            var mapping = new java.util.LinkedHashMap<String, String>();
            mapping.put("CARD", "#/components/schemas/CardPayment");
            mapping.put("BANK_TRANSFER", "#/components/schemas/BankTransferPayment");
            mapping.put("POINT", "#/components/schemas/PointPayment");
            choice.setDiscriminator(new io.swagger.v3.oas.models.media.Discriminator().propertyName("type").mapping(mapping));
            schemas.put("PaymentRequest", choice);
        };
    }
}
