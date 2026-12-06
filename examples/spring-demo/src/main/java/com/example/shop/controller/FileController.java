package com.example.shop.controller;

import com.example.shop.ShopData;
import com.example.shop.auth.ApiException;
import com.example.shop.dto.Files.FileInfo;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;

@RestController
@RequestMapping("/api/files")
@Tag(name = "파일")
@SecurityRequirement(name = "bearerAuth")
public class FileController {
    private final ShopData data;

    public FileController(ShopData data) { this.data = data; }

    @Operation(summary = "파일 업로드", description = "5MB 이하 파일과 설명·태그를 multipart로 보냅니다.")
    @ApiResponse(responseCode = "413", description = "5MB 초과")
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public FileInfo upload(
        @Parameter(description = "업로드할 파일", required = true) @RequestPart("file") MultipartFile file,
        @Parameter(description = "파일 설명") @RequestParam(required = false) String description,
        @Parameter(description = "태그 (여러 번 보낼 수 있음)") @RequestParam(required = false) List<String> tags) throws IOException {
        String id = data.nextId("f");
        FileInfo info = new FileInfo(id, file.getOriginalFilename(), file.getContentType(), file.getSize(), description, tags == null ? List.of() : tags, Instant.now());
        data.files.put(id, info);
        data.fileBytes.put(id, file.getBytes());
        return info;
    }

    @Operation(summary = "파일 목록")
    @GetMapping
    public List<FileInfo> list() { return data.files.values().stream().sorted(Comparator.comparing(FileInfo::id)).toList(); }

    @Operation(summary = "파일 정보")
    @GetMapping("/{id}")
    public FileInfo get(@PathVariable String id) { return find(id); }

    @Operation(summary = "파일 내려받기", description = "원본 바이트를 `Content-Disposition: attachment`로 돌려줍니다.")
    @ApiResponse(responseCode = "200", content = @Content(mediaType = "application/octet-stream", schema = @Schema(type = "string", format = "binary")))
    @GetMapping(value = "/{id}/download", produces = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    public ResponseEntity<byte[]> download(@PathVariable String id) {
        FileInfo info = find(id);
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(info.filename(), StandardCharsets.UTF_8).build().toString())
            .contentType(MediaType.APPLICATION_OCTET_STREAM).body(data.fileBytes.get(id));
    }

    @Operation(summary = "파일 삭제")
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String id) { find(id); data.files.remove(id); data.fileBytes.remove(id); }

    private FileInfo find(String id) {
        FileInfo info = data.files.get(id);
        if (info == null) throw ApiException.notFound("파일");
        return info;
    }
}
