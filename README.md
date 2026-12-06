# OpenAPI Studio

[![npm 버전](https://img.shields.io/npm/v/openapi-studio.svg)](https://www.npmjs.com/package/openapi-studio)
[![CI](https://github.com/aqwsde321/openapi-studio/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aqwsde321/openapi-studio/actions/workflows/ci.yml)
[![라이선스](https://img.shields.io/npm/l/openapi-studio.svg)](LICENSE)

**백엔드 페이지에 붙이는 API 문서와 시나리오 실행 도구입니다.**

AI가 시나리오를 만들고, 사람은 화면에서 실행해 결과를 확인합니다.

![시나리오 실행 결과: 단계별 요청·응답·검증](docs/images/scenario-run.gif)

---

## 이런 점이 좋습니다

- **설치가 HTML 한 장입니다.** 별도 서버·회원가입·빌드 없이 기존 백엔드에 붙입니다.
- **기존 명세를 그대로 씁니다.** OpenAPI 3.0/3.1 명세 주소만 연결하면 됩니다.
- **AI가 시나리오를 작성합니다.** 에이전트가 명세를 읽고 YAML을 쓰고 검사하고 실행합니다.
- **파일로 공유합니다.** YAML을 Git으로 관리해 팀이 같은 시나리오를 실행합니다.
- **비밀번호는 파일에 남지 않습니다.** 민감한 값은 실행할 때 입력창으로 받습니다.

---

## 주요 기능

### API 문서

- 경로·태그·설명·요청 필드로 API를 검색합니다.
- 문서 화면에서 바로 요청을 보내고 응답을 확인합니다.
- API 설명의 Mermaid 다이어그램을 그림으로 보여 줍니다.

![API 문서: 소개와 검색, Authorize](docs/images/api-docs.gif)

### 시나리오

- 로그인 → 생성 → 조회처럼 여러 API를 순서대로 실행합니다.
- 앞 응답의 토큰·ID를 다음 요청에 이어 씁니다.
- 단계별 요청·응답·HTTP 상태·검증 결과를 한눈에 봅니다.

![실패한 실행: 검증 차이와 실패 내용 복사](docs/images/scenario-failure.gif)

### AI 연동

- 에이전트 지침과 스킬을 한 번에 설치합니다.
- 작성한 YAML을 검사하고, 허용한 개발 서버에서 직접 실행합니다.
- 실패하면 내용을 복사해 에이전트에게 넘겨 고치게 합니다.

![run 명령의 실패 출력](docs/images/cli-run.gif)

---

## 시작하기

백엔드의 정적 리소스 폴더에 `api-studio.html`을 만들고 `spec-url`을 OpenAPI 명세 주소로 바꿉니다.

```html
<!doctype html>
<html lang="ko">
<meta charset="UTF-8">
<title>OpenAPI Studio</title>
<body style="margin:0">
  <openapi-studio spec-url="/v3/api-docs" scenarios-url="./api-scenarios/index.json"></openapi-studio>
  <script src="https://cdn.jsdelivr.net/npm/openapi-studio@latest/dist/openapi-studio.standalone.js"></script>
</body>
</html>
```

- Spring Boot라면 `src/main/resources/static/api-studio.html`에 두고 `/api-studio.html`로 엽니다.
- 시나리오는 HTML 옆 `api-scenarios/index.json`에 YAML을 등록하면 **시나리오** 탭에 나타납니다.
- 자세한 설정은 [설치·설정](docs/setup.md)에 있습니다.

---

## AI에게 맡기기

설치부터 시나리오 작성 환경 준비까지 AI 코딩 도구에 맡길 수 있습니다.

```text
이 프로젝트에 OpenAPI Studio를 설치하고 시나리오 작성 환경을 준비해줘.
아래 가이드를 읽고 순서대로 따라줘.
https://github.com/aqwsde321/openapi-studio/blob/main/docs/ai-setup.md
```

- 설치 뒤에는 "로그인하고 상품을 만든 뒤 조회하는 시나리오 만들어줘"처럼 요청합니다.
- 명령 옵션은 [시나리오 작성 가이드](docs/scenarios.md)에 있습니다.

| 명령 | 하는 일 |
|---|---|
| `npx openapi-studio init <폴더>` | 시나리오 목록, 가이드, 에이전트 지침, 스킬을 만듭니다. |
| `npx openapi-studio validate <폴더>` | 작성한 YAML을 검사합니다. |
| `npx openapi-studio run <파일> --base-url <주소>` | 허용한 서버에서 실제로 실행하고 실패 내용을 출력합니다. |

---

## 문서

- [설치·설정](docs/setup.md): 전체 HTML, 속성, 인증·CORS
- [AI 설정 가이드](docs/ai-setup.md): AI에게 설치를 맡기는 절차
- [시나리오 작성](docs/scenarios.md): YAML 규칙, 실행 입력, 에이전트 작성·실행 절차
- [지원 범위](docs/compatibility.md): 되는 것과 안 되는 것
- [개발·배포](CONTRIBUTING.md): 로컬 실행, 빌드, 초기화 API
- [변경 이력](CHANGELOG.md) · [npm](https://www.npmjs.com/package/openapi-studio)

OpenAPI 3.0/3.1을 지원하며 Swagger 2.0은 지원하지 않습니다. 파일 업로드와 AI 명령(`init`·`validate`·`run`)은 다음 배포 버전부터 쓸 수 있습니다.

MIT License · [라이선스](LICENSE)
