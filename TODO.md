# 남은 작업

2026-12-11 기준. 코드 리뷰 후 진행한 개선 작업에서 남은 항목이다.

## 바로 할 일

- [ ] **화면에서 직접 확인** — 자동 테스트는 통과했지만 눈으로 보지 않았다.
  - 상단 탭 모양이 이전과 같은지 (탭 줄을 `div.studio-tablist`로 한 번 더 감쌌다), ←/→ 키로 탭이 바뀌는지
  - 입력이 필요한 시나리오 실행 시 입력 창이 바로 뜨고, 제출·취소하면 닫히는지
  - 시나리오 상세의 "실행 전 설정 필요"에 전역변수 누락·`Bearer ` 접두사 토큰 항목과 설정하기 링크가 나오는지
- [ ] **push 후 새 CI 확인** — 로컬 `main`의 커밋을 아직 push하지 않았다 (`git rev-list --count origin/main..HEAD`로 확인). 새 CI는 GitHub에서 한 번도 돌지 않았다.
  - `pull_request` 트리거, `format:check` 단계
  - E2E job: ubuntu에서 `npx playwright install --with-deps chromium`과 dev 서버 기동이 되는지

## 리팩터링

- [ ] **`swagger-plugin.tsx` 나누기** — `createSwaggerPlugin` 함수 하나(약 670줄)에 래퍼 컴포넌트 15개, 검색 하이라이트, 인증 상태, execute 래핑이 다 들어 있다. 검색·인증·접근성 래퍼·실행으로 파일을 나눈다.
  - `` `${method.toUpperCase()} ${path}` `` 키 생성 5곳, path·method로 카탈로그 API 찾기 2곳을 함께 정리한다 (`matchesOperation` 등 `scenario.ts` 공통 함수 활용).
- [ ] **`studio.css`를 디자인 토큰으로 정리** — 하드코딩 색 110개, `var()` 29개뿐이다. `#2563a6`, `#e3e8ef`, `#b42318` 등은 `tokens.css`에 없는 별도 팔레트다.
  - 반응형 기준 폭이 520·600·700·800·900·1050·1100px로 제각각이다. 몇 개로 통일한다.
  - 색이 조금씩 바뀔 수 있어 화면 확인이 필요하다.

## 지켜볼 것

- [ ] **`diagram-fit.spec.ts` 390px 간헐 실패** — 한 번 실패했지만 재현되지 않았다 (단독 30회, 전체 2회 통과). 동시에 `DescriptionMarkdown.tsx`가 수정되며 Vite가 페이지를 다시 불러온 탓으로 보인다. CI에서 실패하면 Mermaid SVG 대기 시간(기본 5초)을 늘린다.

## 알고 남겨 둔 것

- `parseScenario`의 이중 `scenarioSchema.parse` — 첫 parse만 잡는 검증(중복 저장 대상·입력 이름, body와 multipart 동시 사용)이 있어 없애면 오류 우선순위가 바뀐다. 코드에 주석으로 적어 두었다.
- `SwaggerUntyped`(any 별칭) 1곳 — 타입 없는 swagger-ui 플러그인 API용.
- 변수 이름 정규식을 다른 정규식 안에 조합해 쓰는 곳(`{{globals.이름}}` 등)은 읽기 어려워져 공통화하지 않았다.
- CLI 쿠키 저장소는 `Secure`·`SameSite`·public suffix 규칙을 적용하지 않는다. CLI는 허용된 개발 서버에만 요청한다.
- `swagger-plugin.tsx`의 `document` 전체 검색(하이라이트, 응답 스크롤, 파라미터 라벨) — 한 페이지에 Studio는 하나만 뜰 수 있어 지금은 문제없다.
