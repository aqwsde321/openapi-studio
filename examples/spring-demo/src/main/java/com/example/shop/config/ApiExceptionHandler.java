package com.example.shop.config;

import com.example.shop.auth.ApiException;
import com.example.shop.dto.ApiError;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import jakarta.validation.ConstraintViolationException;

import java.util.List;

@RestControllerAdvice
public class ApiExceptionHandler {
    private static ResponseEntity<ApiError> reply(HttpStatus status, String message, List<ApiError.FieldIssue> errors) {
        return ResponseEntity.status(status).body(new ApiError(status.value(), message, errors));
    }

    @ExceptionHandler(ApiException.class)
    ResponseEntity<ApiError> api(ApiException e) { return reply(e.status, e.getMessage(), null); }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ApiError> invalid(MethodArgumentNotValidException e) {
        var issues = e.getBindingResult().getFieldErrors().stream().map(f -> new ApiError.FieldIssue(f.getField(), f.getDefaultMessage())).toList();
        return reply(HttpStatus.BAD_REQUEST, "요청값을 확인하세요", issues);
    }

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<ApiError> constraint(ConstraintViolationException e) {
        var issues = e.getConstraintViolations().stream().map(v -> new ApiError.FieldIssue(v.getPropertyPath().toString().replaceAll("^.*\\.", ""), v.getMessage())).toList();
        return reply(HttpStatus.BAD_REQUEST, "요청값을 확인하세요", issues);
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MissingServletRequestParameterException.class, MissingServletRequestPartException.class, MethodArgumentTypeMismatchException.class})
    ResponseEntity<ApiError> badRequest(Exception e) { return reply(HttpStatus.BAD_REQUEST, "요청 형식이 올바르지 않습니다: " + e.getClass().getSimpleName(), null); }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ApiError> tooLarge(Exception e) { return reply(HttpStatus.PAYLOAD_TOO_LARGE, "업로드는 5MB 이하만 가능합니다", null); }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    ResponseEntity<ApiError> media(Exception e) { return reply(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "지원하지 않는 Content-Type입니다", null); }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    ResponseEntity<ApiError> method(Exception e) { return reply(HttpStatus.METHOD_NOT_ALLOWED, "지원하지 않는 메서드입니다", null); }

    @ExceptionHandler({NoHandlerFoundException.class, NoResourceFoundException.class})
    ResponseEntity<ApiError> missing(Exception e) { return reply(HttpStatus.NOT_FOUND, "API를 찾을 수 없습니다", null); }
}
