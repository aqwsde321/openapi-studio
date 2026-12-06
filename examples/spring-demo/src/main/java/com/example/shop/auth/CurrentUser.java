package com.example.shop.auth;

import com.example.shop.dto.Auth.Role;
import com.example.shop.dto.Auth.UserInfo;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;

public final class CurrentUser {
    private CurrentUser() {}
    public static UserInfo of(HttpServletRequest request) { return (UserInfo) request.getAttribute(AuthInterceptor.USER); }
    public static void requireAdmin(HttpServletRequest request) {
        if (of(request).role() != Role.ADMIN) throw new ApiException(HttpStatus.FORBIDDEN, "관리자만 사용할 수 있습니다");
    }
}
