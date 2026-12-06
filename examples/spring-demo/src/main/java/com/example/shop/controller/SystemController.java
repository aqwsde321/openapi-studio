package com.example.shop.controller;

import com.example.shop.dto.ApiError;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.enums.ParameterIn;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.parameters.RequestBody;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/system")
@Tag(name = "시스템")
@Validated
public class SystemController {

    @SecurityRequirements
    @Operation(summary = "상태 확인", description = "로그인 없이 호출할 수 있습니다.", security = {})
    @GetMapping("/health")
    public Map<String, Object> health() { return Map.of("status", "UP", "time", Instant.now().toString()); }

    @Operation(summary = "서버 시간", security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping("/time")
    public Map<String, Object> time() { return Map.of("now", Instant.now().toString(), "zone", java.time.ZoneId.systemDefault().getId()); }

    @Operation(summary = "느린 응답", description = "`seconds`초 동안 기다린 뒤 응답합니다. Studio의 실행 중 표시와 중단 버튼을 시험하세요.",
        security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping("/slow")
    public Map<String, Object> slow(@Parameter(description = "기다릴 시간(초)", example = "3") @RequestParam(defaultValue = "3") @Min(0) @Max(30) int seconds) throws InterruptedException {
        Thread.sleep(seconds * 1000L);
        return Map.of("waitedSeconds", seconds);
    }

    @Operation(summary = "헤더·쿠키 확인", description = "받은 헤더와 쿠키를 그대로 돌려줍니다. Swagger의 header/cookie 파라미터 입력을 시험합니다.",
        security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping("/headers")
    public Map<String, Object> headers(
        @Parameter(in = ParameterIn.HEADER, description = "추적 ID", example = "trace-001") @RequestHeader(name = "X-Trace-Id", required = false) String traceId,
        @Parameter(in = ParameterIn.HEADER, description = "선호 언어", example = "ko-KR") @RequestHeader(name = "Accept-Language", required = false) String language,
        @Parameter(in = ParameterIn.COOKIE, description = "테마 쿠키", example = "dark") @CookieValue(name = "theme", required = false) String theme) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("traceId", traceId);
        result.put("language", language);
        result.put("theme", theme);
        return result;
    }

    @Operation(summary = "에코", description = "받은 JSON을 그대로 돌려줍니다. 임의의 JSON 본문을 시험할 때 씁니다.", security = @SecurityRequirement(name = "bearerAuth"),
        requestBody = @RequestBody(content = @Content(schema = @Schema(type = "object"), examples = {
            @ExampleObject(name = "객체", value = "{\"hello\":\"world\",\"list\":[1,2,3]}"),
            @ExampleObject(name = "중첩", value = "{\"user\":{\"name\":\"홍길동\",\"tags\":[\"a\",\"b\"]}}")})))
    @PostMapping("/echo")
    public Map<String, Object> echo(@org.springframework.web.bind.annotation.RequestBody Object body, @RequestHeader(value = "Content-Type", required = false) String contentType) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("receivedAt", Instant.now().toString());
        result.put("contentType", contentType);
        result.put("body", body);
        return result;
    }

    @Operation(summary = "원하는 상태 코드 받기", description = "요청한 HTTP 상태 코드로 응답합니다. 오류 표시와 검증 실패 화면을 시험합니다.",
        security = @SecurityRequirement(name = "bearerAuth"))
    @ApiResponse(responseCode = "default", description = "요청한 상태 코드", content = @Content(schema = @Schema(implementation = ApiError.class)))
    @GetMapping("/status/{code}")
    public ResponseEntity<ApiError> status(@Parameter(description = "100~599", example = "418") @PathVariable @Min(200) @Max(599) int code) {
        return ResponseEntity.status(code).body(new ApiError(code, "요청한 상태 코드 " + code + "입니다"));
    }
}
