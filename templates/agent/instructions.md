API 시나리오를 만들거나 수정하기 전에 {{GUIDE}}를 읽는다.
실제 OpenAPI 명세를 기준으로 YAML을 작성하고 {{SCENARIO_DIR}}에 저장한다.
새 파일·이름 변경·삭제는 같은 폴더의 index.json에도 반영한다.
작성 후 `npx openapi-studio validate {{SCENARIO_DIR}}`를 실행하고, 문제가 없을 때까지 고쳐 다시 실행한다. Node가 없어 실행할 수 없으면 가이드의 점검 목록으로 직접 확인하고, 검사를 못 했다고 보고한다.
실제 토큰·비밀번호·개인정보를 YAML에 넣지 않는다.
시나리오 작성과 API 실행을 구분한다. 실행은 사용자가 허용한 개발·로컬 서버에서만 `npx openapi-studio run`으로 하고, 운영 서버에는 실행하지 않는다.
