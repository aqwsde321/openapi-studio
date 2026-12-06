# Shop Demo (Spring Boot)

OpenAPI Studio를 시험하기 위한 쇼핑몰 데모 백엔드입니다. 컨트롤러 7개·API 39개로 Swagger의 주요 기능(Bearer 인증, 여러 서버, oneOf 요청 본문, multipart, CSV·바이너리 응답, deprecated, header·cookie 파라미터, 지연 응답, Mermaid 설명)을 담았습니다. 데이터는 메모리에만 있어 재시작하면 처음으로 돌아갑니다.

## 실행

저장소 루트에서 Studio 번들을 만든 뒤 데모를 실행합니다. (JDK 21 필요)

```bash
npm run build
cd examples/spring-demo
./gradlew bootRun
```

- Studio 화면: http://localhost:8080/api-studio.html
- OpenAPI 명세: http://localhost:8080/v3/api-docs
- 데모 계정: `demo` / `demo1234` (일반), `admin` / `admin1234` (관리자)

## 구성

| 구분 | 위치 |
|---|---|
| 컨트롤러 | `src/main/java/com/example/shop/controller/` |
| 태그별 Mermaid 다이어그램 | `config/OpenApiConfig.java`의 `@Tag` 설명 |
| 시나리오 YAML과 목록 | `src/main/resources/static/api-scenarios/` |
| Studio 페이지 | `src/main/resources/static/api-studio.html` |

시나리오는 쇼핑·운영(오래 걸리는 작업)·오류 확인 그룹으로 나뉘어 있습니다.

## 테스트

```bash
./gradlew test
```
