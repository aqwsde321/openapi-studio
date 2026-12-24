import { useEffect, useRef, useState } from "react";
import { parseDotenv } from "../../../../../core/shared/dotenv";
import { parseJson } from "../../../../../core/shared/json";
import type { ApiGlobal, ApiProjectScope, ApiTestingBridge } from "../../../../../core/shared/workspace";
import type { Json } from "../../../../../core/shared/scenario";
import { useGlobalValuesVisible } from "../../../../entities/api-testing/index";

export function GlobalVariablesPanel({
  scope,
  bridge,
  targetName = "",
  targetRequest = 0,
  onSaved,
}: {
  scope: ApiProjectScope;
  bridge: ApiTestingBridge;
  targetName?: string;
  targetRequest?: number;
  onSaved?: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [variables, setVariables] = useState<ApiGlobal[]>([]);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [type, setType] = useState("string");
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [envOpen, setEnvOpen] = useState(false);
  const [envSource, setEnvSource] = useState("");
  const [envNotice, setEnvNotice] = useState("");
  let envValues: Record<string, string> = {},
    envError = "";
  if (envSource.trim()) {
    try {
      envValues = parseDotenv(envSource);
    } catch (error) {
      envError = (error as Error).message;
    }
  }
  const envNames = Object.keys(envValues);
  const replaced = envNames.filter(name => variables.some(variable => variable.name === name)).length;
  const [busy, setBusy] = useState(false);
  // Tokens gather here, so values start hidden (for screen sharing); the choice is remembered.
  const [showValues, toggleValues] = useGlobalValuesVisible();
  // A new variable starts at its name, an existing one at its value. The focus waits a frame for the form,
  // so it must not pull the cursor out of a field the user already went to (their typing would land in another field).
  const focusForm = (field: "name" | "value") => {
    setFormOpen(true);
    requestAnimationFrame(() => {
      const form = formRef.current;
      if (!form) return;
      form.scrollIntoView({ block: "nearest" });
      if (form.contains(document.activeElement)) return;
      form.querySelector<HTMLInputElement>(`[aria-label="${field === "name" ? "전역변수 이름" : "전역변수 값"}"]`)?.focus();
    });
  };
  // The list loaded on open must not land after (and overwrite) the list read right after a save.
  const listRequest = useRef(0);
  const refresh = async () => {
    const request = ++listRequest.current;
    const items = await bridge.listGlobals(scope);
    if (request === listRequest.current) setVariables(items);
  };
  const visibleVariables = variables
    .filter(variable => variable.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
  useEffect(() => {
    void refresh().catch(() => setError("전역변수를 읽지 못했습니다"));
  }, []);
  useEffect(() => {
    if (!targetName) return;
    let active = true;
    void bridge
      .listGlobals(scope)
      .then(items => {
        if (!active) return;
        const existing = items.find(item => item.name === targetName);
        setName(targetName);
        setValue(existing?.displayValue ?? "");
        setType(existing && existing.type !== "string" ? "json" : "string");
        focusForm("value");
      })
      .catch(() => {
        if (active) setError("전역변수를 읽지 못했습니다");
      });
    return () => {
      active = false;
    };
  }, [targetName, targetRequest]);
  return (
    <section className="api-globals-panel">
      <h2>전역변수</h2>
      {/* One note for both sections instead of repeating it under each. */}
      <p className="api-globals-note">
        API 문서와 시나리오가 함께 쓰며 <strong>이 브라우저에만 저장</strong>됩니다.
      </p>
      <header className="api-globals-section-heading">
        <h3>
          전역변수{" "}
          <small aria-live="polite">
            {query.trim() ? `${visibleVariables.length}개 / ${variables.length}개` : `${variables.length}개`}
          </small>
        </h3>
        <span className="api-globals-heading-actions">
          {(variables.length > 0 || formOpen) && (
            <button type="button" aria-pressed={showValues} onClick={toggleValues}>
              {showValues ? "값 숨기기" : "값 보기"}
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            aria-expanded={envOpen}
            onClick={() => {
              setEnvOpen(open => !open);
              setFormOpen(false);
              setError("");
              setEnvNotice("");
            }}
          >
            .env 붙여넣기
          </button>
          {!formOpen && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEnvOpen(false);
                setName("");
                setValue("");
                setType("string");
                setError("");
                focusForm("name");
              }}
            >
              + 변수 추가
            </button>
          )}
        </span>
      </header>
      {envOpen && (
        <form
          className="api-global-editor api-env-editor"
          onSubmit={async event => {
            event.preventDefault();
            if (!envNames.length || envError || busy) return;
            setBusy(true);
            setError("");
            try {
              await bridge.setGlobals(scope, envValues);
              setEnvSource("");
              setEnvOpen(false);
              setEnvNotice(`${envNames.length}개 변수를 저장했습니다.`);
              onSaved?.();
              await refresh();
            } catch {
              setError("변수를 저장하지 못했습니다. 실행 중인지 확인하고 다시 시도하세요.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <legend>.env 일괄 등록</legend>
            <p className="api-field-help">
              .env 내용을 붙여넣으세요. 모든 값은 문자열로 저장하며, 같은 이름만 덮어씁니다. 변수 참조는 그대로 저장합니다.
            </p>
            <textarea
              aria-label=".env 내용"
              autoComplete="off"
              spellCheck={false}
              value={envSource}
              onChange={event => setEnvSource(event.target.value)}
              placeholder={"accessToken=your-token\nbaseUrl=https://api.example.com"}
            />
            {envError && (
              <p role="alert" className="api-warning">
                {envError}
              </p>
            )}
            {!!envNames.length && (
              <p className="api-field-help">
                추가 {envNames.length - replaced}개 · 덮어쓰기 {replaced}개 · 나머지 변수 유지
              </p>
            )}
            <div className="api-actions">
              <button className="api-primary" disabled={!envNames.length || Boolean(envError)}>
                일괄 저장
              </button>
              <button
                type="button"
                onClick={() => {
                  setEnvOpen(false);
                  setEnvSource("");
                }}
              >
                취소
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {envNotice && <p role="status">{envNotice}</p>}
      {variables.length >= 5 && (
        <div className="api-global-list-tools">
          <label className="api-global-search">
            변수 검색
            <input
              aria-label="전역변수 검색"
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="이름으로 검색"
            />
          </label>
        </div>
      )}
      {variables.length === 0 && !formOpen && <p className="api-globals-empty">저장된 변수가 없습니다.</p>}
      {variables.length > 0 && (
        <div className={`api-global-list${showValues ? "" : " is-values-hidden"}`}>
          {variables.length > 0 && visibleVariables.length === 0 && <p>검색 결과가 없습니다.</p>}
          {visibleVariables.map(v => (
            <div className="api-global-row" key={v.name}>
              <div className="api-global-meta">
                <code title={v.name}>{v.name}</code>
                <small>
                  {(
                    { string: "문자열", number: "숫자", boolean: "불리언", object: "객체", array: "배열", null: "null" } as Record<
                      string,
                      string
                    >
                  )[v.type] ?? v.type}
                </small>
              </div>
              <span className="api-global-value">{v.displayValue}</span>
              <div className="api-global-actions">
                <button
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setName(v.name);
                    setValue(v.displayValue);
                    setType(v.type === "string" ? "string" : "json");
                    focusForm("value");
                  }}
                >
                  수정
                </button>
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await bridge.deleteGlobal(scope, v.name);
                      await refresh();
                    } catch {
                      setError("변수를 삭제하지 못했습니다");
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {formOpen && (
        <div className="api-global-editor">
          <h4>{variables.some(variable => variable.name === name) ? `${name} 수정` : "변수 추가"}</h4>
          <form
            ref={formRef}
            onSubmit={async e => {
              e.preventDefault();
              setError("");
              setBusy(true);
              try {
                const parsed: Json = type === "string" ? value : parseJson(value);
                await bridge.setGlobal(scope, name, parsed);
                await refresh();
                setValue("");
                setName("");
                setFormOpen(false);
                onSaved?.();
              } catch {
                setError("변수 이름(영문 시작, 영문·숫자·밑줄)과 값의 형식을 확인하세요. 실행 중에는 변경할 수 없습니다.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <fieldset disabled={busy}>
              <div className="api-global-form-grid">
                <label>
                  변수 이름
                  <input
                    aria-label="전역변수 이름"
                    required
                    pattern="[A-Za-z][A-Za-z0-9_]*"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="accessToken"
                  />
                </label>
                <label>
                  값 형식
                  <select aria-label="전역변수 형식" value={type} onChange={e => setType(e.target.value)}>
                    <option value="string">문자열</option>
                    <option value="json">JSON · 숫자, 불리언, 객체, 배열</option>
                  </select>
                </label>
                <label className="api-global-form-value">
                  값
                  <input
                    aria-label="전역변수 값"
                    className={showValues ? undefined : "api-secret-input"}
                    type="text"
                    autoComplete="off"
                    value={value}
                    onChange={e => setValue(e.target.value)}
                  />
                </label>
                <div className="api-global-form-actions">
                  <button className="api-primary">전역변수 저장</button>
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setName("");
                      setValue("");
                      setType("string");
                    }}
                  >
                    취소
                  </button>
                </div>
              </div>
            </fieldset>
          </form>
        </div>
      )}
      <p className="api-field-help">세션 쿠키는 브라우저가 자동으로 관리합니다.</p>
      {error && (
        <p role="alert" className="api-warning">
          {error}
        </p>
      )}
    </section>
  );
}
