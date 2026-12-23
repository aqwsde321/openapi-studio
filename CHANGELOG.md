# 변경 이력

이 프로젝트의 주요 변경 사항을 기록합니다. 형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를, 버전은 [Semantic Versioning](https://semver.org/lang/ko/)을 따릅니다.

## [Unreleased]

## [0.2.1] - 2026-12-23

### 변경
- 다이어그램 창을 화면에 맞춘 크기로 열고, 작은 다이어그램은 실제 크기보다 키우지 않습니다. 확대 비율은 실제 크기 기준입니다.
- 다이어그램을 마우스로 끌어 옮기고 Ctrl/⌘+휠로 확대·축소합니다. 창 바깥을 누르면 닫힙니다.
- 다이어그램에 Studio 색과 글꼴을 적용합니다. 소스에서 지정한 테마와 배경색은 유지하고, 순서도·상태도에서 읽기 어려운 글자색만 보정합니다.
- 상단 작업 탭을 ←/→/Home/End 키로 옮길 수 있습니다.
- `run`: `Bearer ` 접두사가 붙은 인증 토큰을 요청 전에 알려 줍니다.

### 수정
- `run`: 리다이렉트로 다른 출처(origin)로 넘어가면 `Authorization` 토큰을 보내지 않습니다.
- `run`: 허용되지 않은 호스트로 리다이렉트되거나 리다이렉트가 반복되면 그 이유를 출력합니다.
- `run`: 시나리오에 선언되지 않은 이름을 `--input`으로 넘기면 요청을 보내지 않고 알려 줍니다. 환경변수로 넘긴 입력은 그대로 무시합니다.
- `run`: 쿠키의 만료 시각·경로·도메인을 지켜, 만료됐거나 대상이 아닌 쿠키를 보내지 않습니다.
- 요청이 시간 초과되면 연결 실패 대신 제한 시간 안에 응답이 없었다고 안내합니다.
- 시나리오 입력이 없거나 자료형이 다르면 예외 대신 실행할 수 없는 이유를 표시합니다.
- 여러 API에 같은 이름의 파라미터가 있어도 모든 입력칸에 접근성 라벨을 붙입니다.

## [0.2.0] - 2026-12-06

### 추가
- `npx openapi-studio init <폴더>`: 시나리오 목록, 작성 가이드, 에이전트 지침과 Claude Code 스킬을 한 번에 준비합니다. 기존 파일은 덮어쓰지 않습니다.
- `npx openapi-studio validate <폴더>`: YAML 문법, 단계 참조, 실행 입력 선언, `index.json` 등록을 검사합니다.
- `npx openapi-studio run <파일> --base-url <주소>`: 허용한 서버에서 시나리오를 실제로 실행하고 실패한 단계의 요청·응답·검증 차이를 출력합니다. 기본은 localhost만 허용합니다.
- 실행 결과가 실패하면 **실패 내용 복사** 버튼으로 토큰·비밀번호를 가린 실패 내용을 복사합니다.
- 단계별 실행 입력(`inputs`)에 자료형·필수 여부 배지를 표시하고, 비밀번호·토큰 입력은 가려서 받습니다.
- `multipart/form-data` 파일 업로드 단계를 실행합니다. 파일은 Base64로 YAML에 넣거나 크기를 지정해 생성하며 파일당 5MB까지입니다.
- 명세의 `servers`가 여러 개면 머리말에서 서버를 고르고, 고른 서버를 브라우저에 기억합니다. 서버 이름은 `description`을 씁니다.
- 전역변수에 `.env` 형식 내용을 붙여 넣어 한 번에 등록합니다.
- 다이어그램을 화면 크기·너비에 맞춰 보는 기능을 추가했습니다.
- Authorize 창에서 토큰 후보를 미리 선택하고, 새 토큰의 기본 이름을 `accessToken`으로 정합니다.
- Spring Boot 예제 백엔드(`examples/spring-demo`)를 추가했습니다.

### 변경
- 실행 중 진행 막대를 없애고 실행 중인 단계를 강조선으로 표시합니다. 시나리오 전환·실행 시 화면 깜빡임과 튐을 줄였습니다.
- 전역변수 팝오버, 헤더, 사이드바, 시나리오 상세, API 문서 화면을 다듬고 글자 크기를 정수 단계로 정리했습니다.
- 요청 본문 검증을 중첩 객체·배열·enum까지 확장하고, `allOf`·`oneOf`·`anyOf` 스키마에서도 본문 예시를 만듭니다.
- 프로젝트 시나리오 YAML 하나가 깨져도 나머지 시나리오는 목록에 표시합니다. 깨진 파일은 이전에 읽은 내용을 유지합니다.

### 제거
- 웹 화면은 프로젝트 YAML의 조회·실행 전용이 되었습니다. 로컬 폴더 연결, 브라우저 시나리오 만들기·수정·복제·삭제, 브라우저 사본, YAML 가져오기·내보내기를 제거했습니다. 시나리오는 YAML과 `index.json`에서 관리합니다. 이전 버전에서 브라우저에 저장한 시나리오는 지우지 않지만 목록에 표시하지 않습니다.
- 시나리오 YAML의 `environments`와 `sensitive` 필드를 제거했습니다. 이 필드가 남은 YAML은 오류가 나므로 지워야 합니다.
- `server-name`·`environment-name` 속성(`serverName`·`environmentName` 옵션)을 제거했습니다.

### 문서
- 작성 가이드에 실행 입력 예제, 작성 후 점검 목록, 에이전트가 직접 실행하는 절차를 추가했습니다.

## [0.1.8] - 2026-10-18

### 추가
- 로컬 시나리오 폴더를 연결해 기존 YAML 수정과 브라우저 시나리오의 파일 저장·목록 등록을 지원합니다. 외부 수정 충돌 및 부분 저장 오류를 안내하며 서버 저장 API 없이 개인 폴더에서 동작합니다.
- `scenarios-url` / `scenariosUrl`로 프로젝트 YAML 목록을 연결하고 실행·재로딩·브라우저 사본 만들기를 지원합니다. 프로젝트 파일은 읽기 전용이며 기존 브라우저 시나리오는 보존합니다.
- 시나리오 폴더 규약과 YAML 작성 가이드, 에이전트 설치 지시어, npm 패키지용 시작 템플릿을 제공합니다.

## [0.1.7] - 2026-10-10

### 추가
- OpenAPI 명세 서버가 HTTP Basic 인증을 요구하면 계정 입력 화면을 표시하고 인증 실패 시 재입력할 수 있습니다. 입력한 계정은 저장하지 않으며 API 호출 인증과 분리합니다.

## [0.1.6] - 2026-10-04

### 추가
- 기존 아이콘 링크가 없는 페이지에 Studio 스크립트와 같은 경로의 파비콘을 자동으로 추가합니다. Studio를 제거하면 자동으로 추가한 링크만 정리합니다.

### 문서
- 프레임워크 공통 HTML 사용법과 AI 설정 프롬프트, npm 링크와 배지를 추가했습니다. CDN 예시는 `@latest`를 사용합니다.

## [0.1.5] - 2026-10-04

### 변경
- PR 검증을 제거하고 `main` push에서 빌드·단위 테스트를 실행합니다. 태그 배포는 같은 커밋에서 검증한 npm 패키지를 재사용해 설치·빌드·테스트의 중복 실행을 제거합니다.
- 개인 개발 단계의 E2E 검증을 로컬 `pre-push` 훅으로 옮깁니다. 협업 시작 전 GitHub Actions로 복원하는 기준을 개발 가이드에 기록합니다.

## [0.1.4] - 2026-10-04

### 변경
- npm 배포 워크플로에서 빌드·단위 테스트·E2E를 통과한 결과물을 그대로 배포해 `prepublishOnly`의 중복 빌드를 제거했습니다. 로컬 배포의 사전 검증은 유지합니다.

## [0.1.3] - 2026-10-04

### 변경
- 시나리오 화면을 검색·그룹 목록과 선택한 항목의 상세 화면으로 구성합니다. 실행 흐름과 최근 결과를 전환하고 시나리오별 최근 결과를 페이지에서 유지합니다.

### 추가
- 시나리오 그룹 지정과 복제 기능을 제공합니다. 수정·YAML 내보내기·삭제는 선택한 항목의 상세 화면에서 실행합니다.

### 문서
- README를 사용 가이드로 정리하고 개발·배포 내용을 CONTRIBUTING.md로 분리했습니다.

## [0.1.2] - 2026-10-04

### 추가
- 파비콘(`favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`)을 `dist/`에 포함해 CDN으로 제공합니다.

### 변경
- GitHub Actions의 `v*` 태그 배포가 npm trusted publishing으로 동작합니다. 이 버전부터 npm provenance가 붙습니다.

## [0.1.1] - 미배포

버전 번호만 올리고 npm 배포에 실패해 공개되지 않았습니다. 0.1.2에 포함됩니다.

## [0.1.0] - 2026-10-04

최초 공개.

### 추가
- `<openapi-studio spec-url="...">` 태그 또는 `OpenAPIStudio.init()`으로 백엔드 페이지에 적용합니다. React와 CSS를 포함한 단일 스크립트(`openapi-studio.standalone.js`)입니다.
- Swagger UI 기반 API 문서: 검색, 태그 펼치기/접기, Authorize 토큰으로 개별 요청 실행.
- 시나리오 편집·실행: 단계 간 값 연결, 전역변수, 실행 중 값 입력·취소, 응답 검증.
- YAML 시나리오 가져오기(검토 후 저장)와 `.yaml` 다운로드.
- 시나리오·전역변수를 페이지 origin과 `storage-key`로 구분해 브라우저 IndexedDB에 저장합니다.
- 설명의 Mermaid 다이어그램 렌더링(선택). `mermaid` 옵션을 켜면 별도 파일 `openapi-studio.mermaid.js`를 처음 필요할 때 내려받습니다. 기본값은 꺼짐입니다.
- 번들에 포함된 서드파티 라이선스 고지(`dist/*.LICENSES.txt`).
- CI(빌드·단위·E2E)와 `v*` 태그 push 시 npm 자동 배포 워크플로.

### 제한
- OpenAPI 3.0/3.1, 백엔드 1개, JSON 요청 본문만 지원합니다.
- 한 페이지에 Studio 하나만 사용할 수 있습니다.

[Unreleased]: https://github.com/aqwsde321/openapi-studio/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.8...v0.2.0
[0.1.8]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.7...v0.1.8
[0.1.7]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.6...v0.1.7
[0.1.6]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.5...v0.1.6
[0.1.5]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/aqwsde321/openapi-studio/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/aqwsde321/openapi-studio/compare/bd5a044...v0.1.2
[0.1.0]: https://github.com/aqwsde321/openapi-studio/tree/bd5a044
