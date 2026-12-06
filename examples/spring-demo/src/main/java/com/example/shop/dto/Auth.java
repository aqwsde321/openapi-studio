package com.example.shop.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;

public final class Auth {
    private Auth() {}

    public enum Role { USER, ADMIN }

    @Schema(description = "로그인 요청. 데모 계정: demo / demo1234 (일반), admin / admin1234 (관리자)")
    public record LoginRequest(
        @NotBlank @Schema(example = "demo") String username,
        @NotBlank @Schema(example = "demo1234", format = "password") String password) {}

    public record UserInfo(@Schema(example = "u-1") String id, @Schema(example = "demo") String username,
                           @Schema(example = "데모 사용자") String displayName, Role role) {}

    public record LoginResponse(
        @Schema(description = "Bearer 토큰. 이후 모든 요청의 Authorization 헤더에 사용합니다.", example = "3f6c0a52-...") String accessToken,
        @Schema(example = "Bearer") String tokenType,
        @Schema(description = "만료까지 남은 초", example = "3600") int expiresIn,
        UserInfo user) {}
}
