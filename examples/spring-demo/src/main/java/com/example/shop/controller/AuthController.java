package com.example.shop.controller;

import com.example.shop.auth.AuthService;
import com.example.shop.auth.CurrentUser;
import com.example.shop.dto.ApiError;
import com.example.shop.dto.Auth.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "인증")
public class AuthController {
    private final AuthService auth;

    public AuthController(AuthService auth) { this.auth = auth; }

    @SecurityRequirements
    @Operation(summary = "로그인", description = "아이디·비밀번호로 Bearer 토큰을 받습니다. 세션 쿠키(`shop-session`)도 함께 내려갑니다.",
        security = {})
    @ApiResponse(responseCode = "200", description = "로그인 성공")
    @ApiResponse(responseCode = "401", description = "아이디 또는 비밀번호 불일치",
        content = @Content(schema = @Schema(implementation = ApiError.class),
            examples = @ExampleObject(value = "{\"status\":401,\"message\":\"아이디 또는 비밀번호가 맞지 않습니다\"}")))
    @PostMapping("/login")
    public LoginResponse login(@Valid @RequestBody LoginRequest request, HttpServletResponse response) {
        LoginResponse result = auth.login(request);
        response.addHeader("Set-Cookie", "shop-session=" + result.accessToken() + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + AuthService.TTL_SECONDS);
        return result;
    }

    @Operation(summary = "토큰 갱신", description = "현재 토큰으로 새 토큰을 발급합니다. 이전 토큰은 계속 유효합니다.", security = @SecurityRequirement(name = "bearerAuth"))
    @PostMapping("/refresh")
    public LoginResponse refresh(HttpServletRequest request) { return auth.issue(CurrentUser.of(request)); }

    @Operation(summary = "내 정보", security = @SecurityRequirement(name = "bearerAuth"))
    @GetMapping("/me")
    public UserInfo me(HttpServletRequest request) { return CurrentUser.of(request); }

    @Operation(summary = "로그아웃", description = "현재 토큰을 폐기합니다.", security = @SecurityRequirement(name = "bearerAuth"))
    @ApiResponse(responseCode = "204", description = "폐기됨")
    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestHeader("Authorization") String authorization) { auth.logout(authorization); }
}
