package com.example.shop.auth;

import com.example.shop.dto.Auth.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@Service
public class AuthService {
    public static final int TTL_SECONDS = 3600;
    private record Account(String password, UserInfo user) {}
    private record Session(UserInfo user, Instant expiresAt) {}

    private final Map<String, Account> accounts = Map.of(
        "demo", new Account("demo1234", new UserInfo("u-1", "demo", "데모 사용자", Role.USER)),
        "admin", new Account("admin1234", new UserInfo("u-2", "admin", "관리자", Role.ADMIN)));
    private final Map<String, Session> sessions = new ConcurrentHashMap<>();

    public LoginResponse login(LoginRequest request) {
        Account account = accounts.get(request.username());
        if (account == null || !account.password().equals(request.password()))
            throw new ApiException(HttpStatus.UNAUTHORIZED, "아이디 또는 비밀번호가 맞지 않습니다");
        return issue(account.user());
    }

    public LoginResponse issue(UserInfo user) {
        String token = UUID.randomUUID().toString();
        sessions.put(token, new Session(user, Instant.now().plusSeconds(TTL_SECONDS)));
        return new LoginResponse(token, "Bearer", TTL_SECONDS, user);
    }

    public UserInfo authenticate(String header) {
        if (header == null || !header.startsWith("Bearer ")) throw new ApiException(HttpStatus.UNAUTHORIZED, "로그인이 필요합니다");
        Session session = sessions.get(header.substring(7).trim());
        if (session == null || session.expiresAt().isBefore(Instant.now())) throw new ApiException(HttpStatus.UNAUTHORIZED, "토큰이 없거나 만료되었습니다");
        return session.user();
    }

    public void logout(String header) { if (header != null && header.startsWith("Bearer ")) sessions.remove(header.substring(7).trim()); }
}
