# OpenAPI Studio

[![npm 버전](https://img.shields.io/npm/v/openapi-studio.svg)](https://www.npmjs.com/package/openapi-studio)
[![CI](https://github.com/aqwsde321/openapi-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aqwsde321/openapi-studio/actions/workflows/ci.yml)
[![라이선스](https://img.shields.io/npm/l/openapi-studio.svg)](LICENSE)

**백엔드 페이지에 붙이는 API 문서 + 시나리오 실행 도구입니다.**

기존 OpenAPI 명세를 연결하면 API를 검색하고 직접 호출할 수 있습니다. 여러 API를 이어 호출하는 시나리오는 YAML로 작성하고, 웹에서 실행 흐름과 단계별 결과를 확인합니다.

![로그인 → 항목 생성 → 조회 시나리오 실행](docs/images/scenario-run.gif)

## 주요 기능

| 기능 | 할 수 있는 일 |
|---|---|
| API 문서·검색 | 경로·태그·설명·요청 필드 검색, Swagger UI에서 직접 요청 |
| 시나리오 실행 | 로그인 → 생성 → 조회처럼 여러 API를 순서대로 호출 |
| 응답값 연결 | 응답의 토큰·ID를 저장해 다음 요청에서 사용 |
| 결과 확인 | 단계별 요청·응답, HTTP 상태와 검증 결과 확인 |
| 파일 업로드 | JSON 외에 `multipart/form-data` 요청과 생성 테스트 파일 사용¹ |
| 파일로 공유 | YAML과 목록을 Git으로 관리하고 팀이 같은 시나리오 실행 |

**시나리오는 파일에서 작성하고 웹에서는 조회·실행만 합니다.** 별도 저장 서버나 회원가입은 필요 없습니다.

<details>
<summary>API 검색 화면 보기</summary>

![API 검색과 요청 형식 확인](docs/images/api-explore.gif)

</details>

## 빠른 시작

백엔드의 정적 리소스 경로에 `api-studio.html`을 만듭니다.

```html
<!doctype html>
<html lang="ko">
<meta charset="UTF-8">
<title>OpenAPI Studio</title>
<body style="margin:0">
  <openapi-studio spec-url="/v3/api-docs"></openapi-studio>
  <script src="https://cdn.jsdelivr.net/npm/openapi-studio@latest/dist/openapi-studio.standalone.js"></script>
</body>
</html>
```

`spec-url`을 실제 OpenAPI 명세(JSON/YAML) 주소로 바꾸고 서버에서 이 페이지를 여세요. Spring Boot 기본 설정이라면 `src/main/resources/static/api-studio.html`에 두고 `/api-studio.html`로 접속합니다.

시나리오를 사용하려면 HTML 옆에 파일을 두고 목록 주소를 추가합니다.

```text
정적 리소스 폴더/
├── api-studio.html
└── api-scenarios/
    ├── index.json
    └── login.yaml
```

```html
<openapi-studio spec-url="/v3/api-docs" scenarios-url="./api-scenarios/index.json"></openapi-studio>
```

`index.json`에 등록한 YAML이 **시나리오** 탭에 표시됩니다. 파일을 바꾼 뒤 서버에 반영하고 **프로젝트 다시 불러오기**를 누르면 됩니다. 개인용 파일은 Git에서 제외한 정적 폴더에 같은 방식으로 연결할 수 있습니다.

## 자세히 보기

- [설치·설정](docs/setup.md): 전체 HTML, AI 설치 프롬프트, 옵션, 인증·CORS, 지원 범위
- [시나리오 작성](docs/scenarios.md): YAML 예제, 목록 등록, 팀 공유·개인용 폴더
- [개발·배포](CONTRIBUTING.md): 로컬 실행, 빌드, JavaScript 초기화 API
- [변경 이력](CHANGELOG.md) · [npm](https://www.npmjs.com/package/openapi-studio)

OpenAPI 3.0/3.1을 지원합니다. ¹ 파일 업로드와 조회·실행 전용 시나리오 화면은 현재 저장소 개발 버전 기준이며, CDN은 해당 변경을 포함한 배포 버전이 필요합니다.

MIT License · [라이선스](LICENSE)
