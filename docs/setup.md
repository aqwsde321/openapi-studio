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

프로젝트를 읽을 수 있는 AI 코딩 도구에 아래 프롬프트를 전달하면 됩니다.

```text
현재 프로젝트에 OpenAPI Studio와 프로젝트 시나리오 폴더를 추가해줘.

- 프로젝트가 제공하는 OpenAPI 3.0/3.1 명세의 JSON/YAML 주소를 찾아줘.
  Swagger UI가 있다면 그 화면이 불러오는 명세를 사용해줘.
  명세가 없거나 Swagger 2.0만 제공한다면 먼저 알려줘.
- 이 프로젝트에서 정적 HTML을 제공하는 경로에 api-studio.html을 만들어줘.
- 같은 정적 리소스 경로에 api-scenarios/ 폴더와 index.json을 만들어줘.
  목록의 초기 내용은 {"version":1,"scenarios":[]}이야. 기존 파일은 보존해줘.
- HTML에 아래 태그와 스크립트를 넣고, spec-url을 찾은 명세 주소로 바꿔줘.
  scenarios-url은 HTML 기준 상대 경로야. 프로젝트의 실제 제공 URL에 맞춰줘.

  <openapi-studio spec-url="/openapi.json" scenarios-url="./api-scenarios/index.json"></openapi-studio>
  <script src="https://cdn.jsdelivr.net/npm/openapi-studio@latest/dist/openapi-studio.standalone.js"></script>

- OpenAPI Studio의 docs/scenarios.md를 읽고 프로젝트의 docs/api-scenarios.md에
  작성 규칙, 실제 저장 폴더, 목록·페이지 URL, 갱신 방법을 기록해줘.
  원문: https://github.com/aqwsde321/openapi-studio/blob/main/docs/scenarios.md
  npm 패키지에도 docs/scenarios.md와 templates/가 포함돼 있어.
- 프로젝트의 기존 에이전트 지침 파일에 시나리오 작성 전 이 가이드를 읽도록 추가해줘.
  지침 파일이 없다면 루트 AGENTS.md에 참조를 남겨줘. 기존 내용은 보존해줘.
- 실제 명세와 일치하는 안전한 조회 시나리오 하나를 YAML로 만들고 index.json에 등록해줘.
  예제 API 경로를 그대로 사용하거나 토큰·비밀번호·실제 개인정보를 파일에 넣지 마.
  실행은 명시적으로 요청받았을 때만 해줘. 적절한 조회 API가 없으면 목록을 비워둬.
- 페이지는 가능하면 API와 같은 origin에서 제공하고, 기존 인증·접근 권한을 유지해줘.
  YAML과 목록 파일에도 같은 접근 권한을 적용해줘.
- 적용 후 실제 생성 경로, 접속 URL, 시나리오가 목록에 표시되는지 확인한 결과를 알려줘.
```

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

- OpenAPI 3.0 / 3.1 (Swagger 2.0 명세는 지원하지 않습니다)
- 명세는 5MB 이하의 JSON/YAML 문서 하나로 제공합니다. 외부 `$ref`가 있다면 하나의 문서로 묶어야 합니다.
- 백엔드 서버 1개, JSON 및 `multipart/form-data` 요청 본문
- 파일 업로드는 현재 저장소 개발 버전에 포함됩니다. CDN 사용 시 해당 기능을 포함한 배포 버전이 필요합니다.
- 첨부 내용은 Base64로 YAML에 포함됩니다. 파일당 최대 5MB이며 전체 시나리오 YAML은 1MB 이하입니다. 생성 테스트 파일은 생성 설정을 저장합니다.
- 한 페이지에 Studio 1개
