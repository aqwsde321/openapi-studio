# AI에게 프로젝트 설정 맡기기

이 문서는 AI 코딩 도구가 프로젝트에 OpenAPI Studio를 설치하고 시나리오 작성 환경을 준비할 때 따르는 절차입니다.

## 사람이 하는 일

- 프로젝트를 읽을 수 있는 AI 코딩 도구에 아래 프롬프트를 그대로 전달합니다.
- 끝나면 에이전트가 알려 준 접속 URL을 열어 시나리오가 목록에 보이는지 확인합니다.

## 전달할 프롬프트

```text
이 프로젝트에 OpenAPI Studio를 설치하고 시나리오 작성 환경을 준비해줘.

1. 프로젝트가 제공하는 OpenAPI 3.0/3.1 명세(JSON·YAML) 주소를 찾아줘.
   - Swagger UI가 있다면 그 화면이 불러오는 명세를 사용해줘.
   - 명세가 없거나 Swagger 2.0뿐이면 먼저 알려줘.
2. 정적 HTML을 제공하는 경로를 찾고, 그 아래 api-scenarios 폴더를 시나리오 폴더로 정해줘.
3. 프로젝트 루트에서 npx openapi-studio init <시나리오 폴더>를 실행해줘.
   - 시나리오 목록(index.json), 작성 가이드(docs/api-scenarios.md), 에이전트 지침(AGENTS.md, CLAUDE.md가 있으면 그 파일에도 추가), Claude Code 스킬이 준비돼.
   - 이미 있는 파일은 덮어쓰지 않아. 출력에서 만든 파일과 건너뛴 파일을 확인해줘.
   - Node가 없으면 index.json을 {"version":1,"scenarios":[]}로 만들고, 아래 가이드를 docs/api-scenarios.md로 옮기고, AGENTS.md 또는 CLAUDE.md에 시나리오 작성 전 이 가이드를 읽으라는 내용을 추가해줘. 기존 내용은 보존해줘.
   - 가이드 원문: https://github.com/aqwsde321/openapi-studio/blob/main/docs/scenarios.md
4. 시나리오 폴더 옆에 api-studio.html을 만들어줘.
   - <openapi-studio spec-url="찾은 명세 주소" scenarios-url="./api-scenarios/index.json"></openapi-studio> 태그를 넣어줘.
   - 스크립트는 https://cdn.jsdelivr.net/npm/openapi-studio@latest/dist/openapi-studio.standalone.js 를 불러와줘.
   - 이미 있으면 덮어쓰지 말고 알려줘.
5. docs/api-scenarios.md의 "설치할 때 결정할 경로" 표에 이 프로젝트의 실제 파일 경로와 URL을 채워줘.
6. 실제 명세와 맞는 안전한 조회 시나리오 하나를 만들어 index.json에 등록해줘.
   - 토큰·비밀번호·개인정보를 파일에 넣지 마줘.
   - 적절한 조회 API가 없으면 목록을 비워둬줘.
7. 작성한 뒤 npx openapi-studio validate <시나리오 폴더>로 검사해줘.
   - Node가 없으면 가이드의 점검 목록으로 대신하고 검사하지 못했다고 알려줘.
8. API 실행은 내가 요청할 때만 해줘.
9. 끝나면 만든 파일 경로, 접속 URL, 시나리오가 목록에 보이는지 확인한 결과를 알려줘.
```

## 이후 시나리오 만들기

- 설정이 끝나면 "로그인하고 상품을 만든 뒤 조회하는 시나리오 만들어줘"처럼 요청합니다.
- 에이전트는 프로젝트의 `docs/api-scenarios.md`를 따라 YAML을 작성하고 검사합니다.
- 규칙과 명령 옵션은 [시나리오 작성 가이드](scenarios.md)에 있습니다.
