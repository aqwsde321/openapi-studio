# 설치·설정 가이드

프로젝트 소개와 기능은 [README](../README.md), YAML 문법과 파일 관리는 [시나리오 작성 가이드](scenarios.md)를 참고하세요.

## HTML 설치

`api-studio.html` 파일 하나를 만들고 아래 내용을 넣습니다. 백엔드의 정적 파일 경로에 두고 웹에서 열면 됩니다. 별도 npm 설치나 빌드는 필요 없습니다.

```html
<!doctype html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>OpenAPI Studio</title>
</head>
<body style="margin:0">
  <openapi-studio spec-url="/openapi.json"></openapi-studio>
  <script src="https://cdn.jsdelivr.net/npm/openapi-studio@latest/dist/openapi-studio.standalone.js"></script>
</body>
</html>
```

`/openapi.json`은 예시입니다. `spec-url`을 현재 프로젝트의 **OpenAPI 명세(JSON/YAML) 주소**로 바꾸세요. Swagger UI 화면 주소가 아니라 그 화면이 불러오는 명세 주소입니다. `@latest`는 최신 배포 버전을 사용합니다. 운영에서 업데이트 영향을 통제하려면 `@latest` 대신 특정 버전을 지정하세요.

### Spring Boot 예시

예를 들어 OpenAPI 명세를 `/v3/api-docs`로 제공하는 Spring Boot 프로젝트에서는 다음 순서로 적용합니다.

1. 위 HTML을 `src/main/resources/static/api-studio.html`에 저장합니다.
2. 태그를 `<openapi-studio spec-url="/v3/api-docs"></openapi-studio>`로 바꿉니다.
3. 애플리케이션을 실행하고 `http://localhost:8080/api-studio.html`을 엽니다.
4. 시나리오도 사용하려면 [작성 가이드](scenarios.md)에 따라 YAML과 `index.json`을 추가하고 `scenarios-url`로 연결합니다.

포트·컨텍스트 경로·명세 주소는 실제 서버 설정에 맞춥니다. 다른 프레임워크에서도 정적 HTML을 제공하는 폴더에 같은 파일을 두면 됩니다. 명세와 API를 제공하는 서버에서 HTML도 함께 제공하면 기존 브라우저 인증을 활용할 수 있습니다.

### AI로 설정하기

AI에게 맡기는 방법은 [AI 설정 가이드](ai-setup.md)에 있습니다.

## 설정

`<openapi-studio>` 태그의 속성으로 설정합니다.

| 속성 | 설명 |
|---|---|
| `spec-url` | **필수.** OpenAPI 명세 주소 |
| `scenarios-url` | 프로젝트 시나리오 목록 JSON 주소. 페이지 URL 기준으로 해석하며, 생략하면 시나리오 목록은 비어 있습니다. |
| `storage-key` | **선택.** 저장 데이터를 구분하는 이름. 생략하면 명세 주소를 사용합니다. 명세 주소가 바뀌어도 같은 저장 데이터를 쓰려면 고정값을 지정합니다. |
| `base-url` | API 요청을 보낼 주소. 없으면 명세의 `servers`를 쓰고(여러 개면 화면 머리말에서 고르며, 이름은 `description`), 그것도 없으면 명세를 제공한 서버를 사용합니다. 지정하면 서버 선택 없이 이 주소만 씁니다. |
| `mermaid` | API 설명의 Mermaid 다이어그램을 그림으로 표시합니다. 아래 참고 |
| `credentials` | 다른 도메인으로 쿠키를 보내야 할 때 `include` |

### Mermaid 다이어그램

API 설명에 ```` ```mermaid ```` 블록을 쓴다면 `mermaid` 속성을 추가합니다.

```html
<openapi-studio spec-url="/openapi.json" mermaid></openapi-studio>
```

다이어그램을 처음 열 때 필요한 파일을 추가로 내려받습니다. 속성이 없으면 다이어그램 원문이 코드로 표시됩니다.

## 시나리오 연결

시나리오 파일의 배치·목록 등록·갱신 절차는 [시나리오 작성 가이드](scenarios.md)에 있습니다. 웹은 `scenarios-url`에서 목록과 YAML을 읽어 조회·실행하며, 파일을 생성·수정·삭제하지 않습니다.

## 알아둘 점

- **저장 위치**: 시나리오는 서버의 YAML에서 읽습니다. 전역변수·API 문서 요청 입력은 브라우저에 저장되며 사이트 데이터를 지우면 사라집니다. 이전 버전의 브라우저 시나리오는 삭제하지 않지만 현재 목록에는 표시하지 않습니다.
- **YAML 공유 시**: 전역변수의 실제 값(토큰 등)은 YAML에 들어가지 않습니다. 직접 입력한 요청값은 들어갑니다.
- **실행 결과**: 최근 결과는 새로고침하면 사라집니다.
- **파비콘**: 기존 아이콘 링크가 없으면 스크립트와 같은 경로의 파비콘을 자동으로 사용합니다. 기존 사이트 아이콘은 유지합니다.
- **명세 접근**: 브라우저에서 명세 URL을 읽을 수 있어야 합니다. 기존 브라우저 인증 정보를 사용하며, 서버가 HTTP Basic 인증을 요구하면 Swagger 계정의 아이디·비밀번호 입력 화면을 표시합니다. 인증 실패 시 다시 입력할 수 있으며 계정은 저장하지 않습니다. 명세 접근용 계정은 API 호출용 Authorize와 별개입니다. 별도 Bearer 헤더 설정은 지원하지 않습니다.
- **다른 도메인의 명세 인증**: 서버에서 `Authorization` 요청 헤더를 CORS로 허용해야 합니다. `WWW-Authenticate` 응답 헤더를 노출하지 않는 서버도 401 응답에서 계정을 입력할 수 있습니다.
- **다른 도메인**: Studio 페이지와 명세·API 서버의 도메인이 다르면 해당 서버에 CORS 설정이 필요합니다. 같은 서버에서 제공하는 구성을 권장합니다.
- **CSP**: Content-Security-Policy를 쓴다면 `script-src`에 `https://cdn.jsdelivr.net`을 추가하세요.

## 지원 범위

되는 것과 안 되는 것은 [지원 범위](compatibility.md)에 정리했습니다.
