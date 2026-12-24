# 프로젝트 시나리오 작성 가이드

이 문서는 사람과 에이전트가 함께 사용하는 OpenAPI Studio YAML 규칙입니다. 별도 에이전트 스킬 설치 없이 프로젝트에 복사해 사용할 수 있습니다. npm 패키지에는 이 가이드와 `templates/`가 포함됩니다.

## 설치할 때 결정할 경로

먼저 프로젝트의 실제 정적 리소스 제공 설정과 OpenAPI 명세 URL을 확인합니다. 예를 들어 Spring Boot의 기본 정적 리소스 경로를 사용하는 경우 다음과 같이 배치할 수 있습니다. 설정이 다르면 그 설정을 따릅니다.

```text
src/main/resources/static/
├── api-studio.html
└── api-scenarios/
    ├── index.json
    └── users/list.yaml
docs/
└── api-scenarios.md
```

다른 프레임워크도 `api-studio.html` 옆에 `api-scenarios/`를 두면 같은 구성을 사용할 수 있습니다. 단순히 로컬 폴더에 저장하는 것과 HTTP로 제공되는 것은 다릅니다. URL로 파일을 읽을 수 있도록 서버의 정적 리소스 설정에 연결하세요.

프로젝트 가이드에는 아래 항목을 실제 값으로 채워 기록합니다.

| 항목 | 예시 |
|---|---|
| Studio HTML 파일 | `src/main/resources/static/api-studio.html` |
| YAML 저장 폴더 | `src/main/resources/static/api-scenarios/` |
| 시나리오 목록 파일 | `src/main/resources/static/api-scenarios/index.json` |
| Studio 페이지 URL | `/api-studio.html` |
| 목록 URL | `/api-scenarios/index.json` |
| OpenAPI 명세 URL | `/v3/api-docs` |
| 리소스 갱신 방법 | 개발 서버가 원본을 제공하는지, 빌드·복사·재시작이 필요한지 |

`templates/api-studio.html`과 `templates/api-scenarios/index.json`을 시작점으로 사용합니다. `spec-url`은 실제 명세 URL로 바꾸고, 페이지의 `scenarios-url="./api-scenarios/index.json"`을 유지하거나 실제 목록 URL로 바꿉니다. 기존 파일을 덮어쓰지 않습니다.

프로젝트 루트에서 `npx openapi-studio init <시나리오 폴더>`를 실행하면 `index.json`, 이 가이드(`docs/api-scenarios.md`), 에이전트 지침, Claude Code 스킬(`.claude/skills/openapi-studio-scenarios/`)을 한 번에 준비합니다. 이미 있는 파일은 덮어쓰지 않습니다. 설치되는 지침 문구는 패키지의 `templates/agent/instructions.md`에 있습니다. 설정 전체를 AI에게 맡기려면 [AI 설정 가이드](https://github.com/aqwsde321/openapi-studio/blob/main/docs/ai-setup.md)를 따릅니다.

## 파일 목록

`index.json`은 다음 형식을 사용합니다. 아직 시나리오가 없다면 `scenarios`를 빈 배열로 둡니다.

```json
{
  "version": 1,
  "scenarios": [
    { "file": "users/list.yaml", "groupPath": ["회원"], "tags": ["조회"] }
  ]
}
```

- `file`: 필수. `index.json`과 같은 폴더 또는 하위 폴더의 `.yaml` / `.yml` 파일 경로입니다. 목록 파일 기준 상대 경로를 사용하세요.
- `groupPath`: 선택. 화면에 표시할 그룹 경로를 문자열 배열로 씁니다.
- `tags`: 선택. 시나리오 메타데이터입니다.
- 같은 파일은 한 번만 등록합니다. 목록은 최대 100개이며, 목록과 각 YAML은 각각 1MB 이하입니다.
- 다른 origin의 YAML, 상위 폴더, 쿼리·해시가 붙은 파일 주소는 지원하지 않습니다. 목록과 파일 URL은 리다이렉트 없이 직접 내용을 반환해야 합니다.
- 목록·YAML 요청은 `credentials` 설정에 따라 브라우저 인증 정보를 사용합니다. 명세 입력창에서 입력한 Basic 계정이나 API 호출용 Bearer 토큰을 전달하지 않습니다. 인증 오류가 나면 이 파일들의 서버 접근 설정을 확인하세요.

목록은 JSON이고 각 시나리오는 YAML입니다. JSON 목록의 `version: 1`을 YAML에 넣지 마세요.

## 가장 작은 시나리오

아래 `/users`는 설명용입니다. 실제 명세에 있는 경로와 응답 상태로 바꿉니다.

```yaml
name: 회원 목록 조회
server: backend
steps:
  - api: GET /users
    expect:
      - source: status
        operator: equals
        value: 200
```

최상위 필드는 `name`, `description`, `server`, `auth`, `onFailure`, `steps`, 선택적 `id`만 지원합니다. 보통 `id`는 생략합니다. 프로젝트 목록의 항목은 파일 URL로 식별되므로 같은 이름의 파일도 서로 덮어쓰지 않습니다. 파일 이름을 바꾸면 새 항목으로 취급합니다.

- `name`: 필수. 목록에서 구분하기 쉬운 업무 흐름 이름입니다.
- `server`: 보통 `backend`를 씁니다. 단계마다 지정할 수도 있지만 Studio는 한 백엔드만 지원합니다.
- `auth`: 선택. `globals.accessToken`처럼 Bearer 토큰을 가진 전역변수 이름입니다.
- `onFailure`: 기본값 `stop`. 실패해도 다음 단계를 실행해야 할 때만 `continue`를 씁니다.
- `steps`: 필수. 실행 순서대로 하나 이상의 단계를 씁니다.

## API와 요청값

각 단계의 `api`는 `POST /items` 같은 **대문자 메서드 + 명세의 경로** 문자열입니다. 절대 URL, `operationId` 객체, 실제 ID가 들어간 경로를 쓰지 않습니다.

```yaml
name: 항목 생성 및 조회
server: backend
steps:
  - name: 생성
    api: POST /items
    body:
      name: 테스트 항목
    expect:
      - { source: status, operator: equals, value: 201 }
  - name: 조회
    api: GET /items/{id}
    pathParams:
      id: "{{steps.1.response.body./id}}"
    query:
      detail: true
    headers:
      Accept: application/json
    expect:
      - { source: body, pointer: /name, operator: equals, value: 테스트 항목 }
```

`pathParams`, `query`, `headers`, `body`는 단계 바로 아래에 둡니다. `request:`로 감싸지 않습니다. 헤더 값은 문자열입니다. JSON 요청 본문만 실행할 수 있고, GET/HEAD에는 본문을 보내지 않습니다. 쿠키는 브라우저가 관리하므로 직접 `cookies`나 `Cookie` 헤더를 작성하지 않습니다. 필수 필드·자료형·경로·응답 구조는 실제 명세를 확인합니다.

## 앞 단계 값 연결

단계 번호는 **1부터 시작**하며 현재 단계보다 앞선 단계만 참조할 수 있습니다. 표현식 전체를 따옴표로 감쌉니다.

| 표현식 | 의미 |
|---|---|
| `"{{steps.1.response.body./data/id}}"` | 1단계 응답 JSON의 `data.id` |
| `"{{steps.1.response.header.X-Request-Id}}"` | 1단계 응답 헤더 |
| `"{{steps.1.request.body./name}}"` | 1단계 요청 JSON의 `name` |
| `"{{steps.1.request.query./page}}"` | 1단계 요청 쿼리의 `page` |
| `"{{globals.accessToken}}"` | 브라우저에 설정한 전역변수 |
| `"{{inputs.username}}"` | 해당 단계나 앞 단계에서 선언한 실행 입력 |

본문 경로는 JSON Pointer입니다. `/data/items/0/id`는 첫 번째 항목의 ID이고, 키에 `/`가 있으면 `~1`, `~`가 있으면 `~0`으로 표기합니다. 표현식 하나만 쓰면 원래 JSON 값의 자료형을 유지합니다. 문자열의 일부로 넣으면 문자열로 치환됩니다.

- `{{steps.…}}`, `{{inputs.…}}`, `{{globals.…}}`가 아닌 `{{이름}}`은 참조로 보지 않고 적은 그대로 보냅니다. `{{token}}`처럼 앞부분을 빠뜨린 실수는 검사에서 잡히지 않으니 직접 확인하세요.
- `1234567890123456789`처럼 JavaScript가 정확히 다루지 못하는 큰 정수도 모든 자릿수를 유지합니다. 결과 화면에는 따옴표가 붙은 값으로 보이고, 명세가 숫자로 정한 본문 필드에는 숫자로 보냅니다.

단계 순서를 바꿀 때는 모든 `steps.N` 참조도 확인합니다. 내부 형식인 `vars`, `valueBindings`, 단계 `id`는 작성하지 않습니다.

## 인증과 실행 입력

파일에는 실제 토큰이나 비밀번호를 저장하지 않습니다. 실행 입력을 선언하거나 브라우저의 전역변수로 설정합니다.

```yaml
name: 로그인 후 내 정보 조회
server: backend
auth: globals.accessToken
steps:
  - name: 로그인
    api: POST /auth/login
    auth: none
    inputs:
      - { name: username, label: 테스트 계정 아이디 }
      - { name: password, label: 테스트 계정 비밀번호 }
    body:
      username: "{{inputs.username}}"
      password: "{{inputs.password}}"
    extract:
      - { pointer: /accessToken, target: globals.accessToken }
  - name: 내 정보
    api: GET /me
    expect:
      - { source: body, pointer: /id, operator: exists }
```

경로·요청 필드·토큰 경로는 설명용이므로 실제 명세에 맞게 변경하세요. 위 로그인 단계는 기본 인증을 `auth: none`으로 해제하고, 추출한 토큰을 다음 단계부터 사용합니다. 토큰 변수에는 `Bearer ` 접두사를 넣지 않습니다. `auth`와 `Authorization` 헤더를 중복 지정하지 않습니다.

단계의 `inputs`는 `name`, 선택적 `label`, `type`, `required`를 지원합니다. `type`은 `string`(기본), `number`, `boolean`, `object`, `array`이고 `required` 기본값은 `true`입니다. 이름은 영문자로 시작하는 영문·숫자·밑줄입니다. 입력은 필요한 단계에서 요청되며, 같은 이름의 기존 값이 있으면 재사용될 수 있습니다.

입력창에서의 동작은 다음과 같습니다.

- 입력은 해당 단계의 API를 호출하기 직전에 한 값씩 묻습니다. 값은 그 실행에만 쓰고 시나리오에 저장하지 않습니다.
- `string`은 그대로, `number`는 숫자 입력칸으로 받습니다. `boolean`, `object`, `array`는 JSON으로 입력합니다(예: `true`, `{"type":"POINT","points":5000}`, `["a","b"]`).
- 이름이나 `label`이 비밀값을 뜻하면(`password`, `pw`, `secret`, `token`, `jwt`, `apiKey`, `비밀번호`, `암호`, `토큰`, `인증 키` 등) 입력이 `•••`로 가려집니다. 다만 요청에 들어간 값은 실행 결과 화면에 보이므로, 실제 운영 비밀번호를 쓰는 입력은 만들지 마세요.
- `required: false`인 입력은 비워 둘 수 있습니다. 비우면 그 입력만 값으로 쓴 필드·쿼리·헤더를 빼고 보내므로, 해당 API에서 생략할 수 있는 값인지 명세로 확인하세요. 문자열 안에 넣은 자리는 빈 문자열이 되고, 비운 입력과 비교하는 검증은 건너뜁니다. 경로 변수에 쓴 입력을 비우면 그 단계는 실행되지 않습니다.
- 입력 `label`에는 사람이 알아볼 안내를 씁니다. 허용 값이 정해져 있으면 `label: "분류 (BOOK, FOOD, ELECTRONICS)"`처럼 적어 두세요.

```yaml
name: 상품 등록 (자료형별 실행 입력)
server: backend
auth: globals.accessToken
steps:
  - name: 상품 정보를 입력해 등록
    api: POST /products
    inputs:
      - { name: productName, label: 상품 이름 }
      - { name: price, label: 가격(원), type: number }
      - { name: tags, label: 태그 목록, type: array, required: false }
    body:
      name: "{{inputs.productName}}"
      price: "{{inputs.price}}"
      tags: "{{inputs.tags}}"
    expect:
      - { source: status, operator: equals, value: 201 }
```

`extract`는 성공한 응답에서 전역변수로 값을 저장합니다. 본문은 `pointer`, 헤더는 `source: header`와 `header`를 지정하고 `target: globals.이름`을 씁니다. 전역변수는 브라우저에 유지됩니다. 한 시나리오에서만 값을 전달하려면 앞 단계 참조를 사용하세요.

## 응답 검증

`expect`는 검증 항목 목록입니다.

| 필드 | 값 |
|---|---|
| `source` | `status`, `body`, `header` |
| `pointer` | `body`일 때 필수. 전체 본문은 빈 문자열 `""` |
| `header` | `header`일 때 필수. 헤더 이름 |
| `operator` | `equals`, `exists`, `contains` |
| `value` | `equals` / `contains`일 때 필수. JSON 자료형을 유지해서 작성 |

HTTP 상태 검증을 생략하면 기본적으로 2xx를 기대합니다. 실패 상태를 검증하려면 상태 기대값을 직접 씁니다. `equals`는 JSON 값과 자료형을 비교하고, `contains`는 문자열 부분 포함 또는 배열 원소 일치를 확인합니다. `exists`는 값이 존재하는지 확인합니다. 기대값에도 앞 단계 참조를 사용할 수 있습니다.

## 에이전트가 직접 실행하기

사용자가 **실행해도 된다고 말한 개발·로컬 서버**에서만 사용합니다. 운영 서버와 사용자가 허용하지 않은 서버에는 실행하지 않습니다.

```bash
npx openapi-studio run api-scenarios/users/list.yaml --base-url http://localhost:8080
```

- 기본으로 `localhost`만 호출합니다. 다른 개발 서버는 사용자가 알려준 호스트만 `--allow-host dev.example.com`으로 추가합니다. 리다이렉트도 허용된 호스트로만 따라갑니다.
- 명세는 기본으로 `<base-url>/v3/api-docs`에서 읽습니다. 다르면 `--spec <URL 또는 파일>`로 지정합니다.
- 실행 입력은 `--input 이름=값`, 전역변수(예: 토큰)는 `--global 이름=값`입니다. 비밀번호·토큰은 명령 이력에 남지 않도록 환경변수 `OPENAPI_STUDIO_INPUT_이름`, `OPENAPI_STUDIO_GLOBAL_이름`으로 넘깁니다. 사용자가 값을 알려주지 않았다면 만들어 내지 말고 요청합니다.
- 통과하면 종료 코드 0, 실패하면 1입니다. 실패 출력에는 실패한 단계의 요청·응답·검증 차이가 나옵니다. 이름이 토큰·비밀번호·API 키 등을 뜻하는 값과 JWT는 가려지지만, 다른 이름에 담긴 비밀값은 그대로 보일 수 있으므로 공유하기 전에 확인합니다.
- 실행 전 점검(없는 API, 없는 전역변수)에 걸리면 요청을 보내지 않고 이유를 알려줍니다.
- 쿠키는 한 번 실행하는 동안만 유지합니다. 화면에 저장된 전역변수와 로그인 세션은 쓰지 않습니다.

## 에이전트 작성 절차

1. 이 프로젝트 가이드와 OpenAPI 명세를 읽고 실제 API·필수 입력·응답 구조를 확인합니다.
2. 사용자가 요청한 흐름을 YAML로 작성합니다. 최초 설치 예제는 가능한 경우 안전한 조회 API 하나로 구성하고, 경로를 임의로 만들지 않습니다.
3. YAML을 지정된 `api-scenarios/`에 저장하고 `index.json`의 파일 경로·그룹을 등록합니다. 기존 항목은 보존합니다.
4. 정적 리소스 갱신 방법에 따라 서버에 반영하고 Studio에서 **프로젝트 다시 불러오기**를 누릅니다.
5. 선택한 시나리오의 문법·필수값·API 연결 안내를 확인합니다. 목록 표시는 API 실행 성공을 의미하지 않습니다. 실행 요청이 없으면 API를 호출하지 않습니다.
6. 생성·수정한 경로와 확인 결과, 미확인 항목을 보고합니다.
7. 사용자가 개발·로컬 서버 실행을 허용했다면 `run`으로 직접 실행하고, 실패하면 출력을 읽고 고쳐 다시 실행합니다.
8. 사용자가 화면의 **실패 내용 복사**로 붙여 넣은 내용이 있으면 같은 방식으로 원인을 찾아 고치고, 명세와 실제 응답이 다르면 그 차이를 보고합니다.

### 작성 후 점검 목록

YAML을 저장한 뒤 먼저 검사 명령을 실행합니다. 문제가 없다고 나올 때까지 고치고 다시 실행합니다.

```bash
npx openapi-studio validate api-scenarios/
```

`npx`는 Node 20 이상과 npm이 필요합니다. Node만 있으면 받은 `openapi-studio-cli.mjs`를 `node`로 직접 실행해도 됩니다. Node가 전혀 없으면 이 단계를 건너뛰고 아래 점검 목록을 직접 확인한 뒤, 사용자에게 Studio의 **프로젝트 다시 불러오기**로 오류가 없는지 확인해 달라고 요청하고 검사를 못 했다고 보고합니다.

명령은 YAML 문법, 지원하지 않는 키, 단계 참조(`{{steps.N...}}`), 선언되지 않은 `{{inputs.x}}`, 형식이 틀린 참조(`{{step.1...}}`, `{{ inputs.x }}` 등), `index.json` 형식과 등록 누락·없는 파일을 검사합니다. 명세와 대조하는 항목(경로가 실제로 있는지, 자료형)은 검사하지 못하므로 아래를 직접 확인하고 보고에 결과를 적습니다.

- `api`가 `메서드 경로` 형식이고 명세에 실제로 있는 경로입니다(실제 ID가 들어간 경로가 아닙니다).
- `{{steps.N...}}`의 N은 1부터 세며 현재 단계보다 앞선 단계만 가리킵니다. 단계 순서를 바꿨다면 모든 참조를 다시 셉니다.
- `{{ }}` 표현식은 값 전체를 따옴표로 감쌌습니다.
- `{{inputs.x}}`는 같은 단계나 앞 단계의 `inputs`에 선언되어 있고, `type`이 명세의 자료형과 맞습니다.
- 토큰·비밀번호 같은 실제 값이 파일에 없습니다(로그인 값은 실행 입력으로 받습니다).
- `expect`에서 실패를 기대하는 단계는 상태 코드를 직접 적었습니다(생략하면 2xx를 기대합니다).
- 새 파일은 `index.json`에 등록했고 `file` 경로가 목록 파일 기준 상대 경로입니다.
- Studio에서 **프로젝트 다시 불러오기**를 누른 뒤, 목록에 나타나고 단계 수와 "실행 가능" 표시가 정상인지 확인합니다.

예제 전체는 npm 패키지의 `templates/api-scenarios/login-and-create.example.yaml`에 있습니다. 예제는 빈 목록에 자동 등록하지 않으며, 실제 프로젝트에 맞게 바꾼 뒤 등록합니다. npm은 Studio·가이드·템플릿의 배포 수단이고 이 문서는 에이전트 종류에 관계없이 사용할 규칙입니다.

## 저장·갱신과 파일 반영

웹은 프로젝트 YAML의 조회·실행 전용입니다. 시나리오 생성·수정·삭제는 원본 YAML과 `index.json`에서 처리합니다. 브라우저 사본, YAML 가져오기·내보내기, 로컬 폴더 연결은 제공하지 않습니다.

### 팀 공유와 개인용 파일

팀은 `api-studio.html`, `api-scenarios/index.json`, YAML 파일을 함께 Git으로 관리합니다.

혼자 쓰는 시나리오는 정적 리소스 안에 Git에서 제외한 폴더를 두면 됩니다. 웹에서 폴더를 선택하지 않고 같은 방식으로 HTTP로 읽습니다.

```text
src/main/resources/static/
├── api-studio.html
└── local/
    └── api-scenarios/
        ├── index.json
        └── login.yaml
```

프로젝트 `.gitignore` 또는 개인용 `.git/info/exclude`에 `/src/main/resources/static/local/`을 추가하고, HTML의 연결 주소를 다음처럼 지정합니다.

```html
<openapi-studio spec-url="/v3/api-docs" scenarios-url="./local/api-scenarios/index.json"></openapi-studio>
```

목록 파일은 위와 같은 형식입니다. 개인용 HTML 설정도 Git에 반영하고 싶지 않다면 `local/api-studio.html`을 별도로 만들고 `scenarios-url="./api-scenarios/index.json"`을 사용하세요. 이 경우 페이지는 `/local/api-studio.html`에서 엽니다.

Git 제외는 버전 관리만 제외합니다. 정적 파일은 서버에서 접근 가능하므로 개인용 폴더를 운영 배포에 포함하지 말고 실제 토큰·비밀번호는 YAML에 넣지 마세요.


**프로젝트 다시 불러오기**는 목록과 YAML을 다시 요청합니다. `index.json`을 읽지 못하거나 형식이 틀리면 기존 목록을 그대로 두고 오류를 표시합니다. 개별 YAML에 읽기·문법 오류가 있으면 그 파일만 이전에 읽은 내용을 유지하고(처음 읽는 파일이면 목록에서 빠짐) 오류를 표시하며, 나머지 파일은 새 내용으로 바뀝니다. 목록에서 삭제한 항목은 화면에서도 제거합니다. 파일 내용이 바뀌면 이전 실행 결과를 새 내용의 결과로 표시하지 않습니다.

프로젝트 YAML이 가리키는 API 요청은 사용자가 실행 버튼을 눌렀을 때만 전송합니다. YAML과 목록은 서버가 제공하는 파일이므로 문서 페이지와 동일하게 접근 권한을 관리하고 실제 비밀값·개인정보를 넣지 마세요.
