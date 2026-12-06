---
name: openapi-studio-scenarios
description: OpenAPI Studio API 시나리오(YAML)를 새로 작성하거나 수정하고 검사할 때 사용한다. "시나리오 만들어줘", "이 API 흐름 테스트 시나리오로 써줘" 같은 요청에 해당한다.
---

# OpenAPI Studio 시나리오 작성

1. {{GUIDE}}를 먼저 읽는다. YAML 규칙과 작성 절차는 모두 그 문서에 있다.
2. 실제 OpenAPI 명세에서 경로·메서드·요청 본문·응답을 확인한 뒤 YAML을 작성한다.
3. 파일을 `{{SCENARIO_DIR}}`에 저장하고 같은 폴더의 `index.json`에 등록한다.
4. 검사 명령을 실행하고, 문제가 없을 때까지 고쳐 다시 실행한다.

   ```bash
   npx openapi-studio validate {{SCENARIO_DIR}}
   ```

5. 검사가 못 하는 항목(경로가 명세에 있는지, 입력 자료형)은 가이드의 "작성 후 점검 목록"으로 직접 확인한다.
6. 토큰·비밀번호 같은 실제 값은 YAML에 넣지 않고 실행 입력으로 받는다. API 실행은 사용자가 요청했을 때만 한다.
7. 무엇을 만들었고, 무엇을 확인했고, 무엇을 확인하지 못했는지 보고한다.
