import { useState, type FormEvent } from "react";
import { isSecretInput } from "../lib/secret-input";
import { parseJson } from "../../../../../core/shared/json";
import type { Json } from "../../../../../core/shared/scenario";
import type { ApiEnvironmentScope, ApiScenarioInputRequest, ApiTestingBridge } from "../../../../../core/shared/workspace";

const errorText = (error: unknown) => (error as Error).message.replace(/^Error invoking remote method '[^']+': Error: /, "");

const typeName: Record<ApiScenarioInputRequest["type"], string> = {
  string: "문자",
  number: "숫자",
  boolean: "참/거짓(JSON)",
  object: "객체(JSON)",
  array: "배열(JSON)",
};

function parseInput(request: ApiScenarioInputRequest, raw: string): Json {
  if (request.type === "string") return raw;
  if (!raw.trim()) return null;
  try {
    return parseJson(raw);
  } catch {
    throw new Error(`${request.type} 입력은 JSON 형식으로 입력하세요`);
  }
}

/**
 * Asks for a value a running scenario needs before its next call. Shared by the scenario
 * and suite runners; mount it with `key={request.requestId}` so each request starts empty.
 */
export function RunInputModal({
  request,
  scope,
  bridge,
  context,
  onSubmitted,
  onCancel,
}: {
  request: ApiScenarioInputRequest;
  scope: ApiEnvironmentScope;
  bridge: ApiTestingBridge;
  /** Where the run is, e.g. the suite scenario name. */
  context?: string;
  /** Called after the value is accepted; not needed when the request source closes the modal itself. */
  onSubmitted?: () => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const parsed = parseInput(request, value);
      if (request.required && (parsed === null || parsed === "")) throw new Error("필수 입력값을 입력하세요");
      await bridge.submitScenarioInput(scope, {
        requestId: request.requestId,
        runId: request.runId,
        stepId: request.stepId,
        name: request.name,
        value: parsed,
      });
      onSubmitted?.();
    } catch (cause) {
      setError(errorText(cause));
      setSubmitting(false);
    }
  };
  return (
    <div className="api-input-modal-backdrop" role="presentation">
      <form
        className="api-input-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="api-input-title"
        onSubmit={event => void submit(event)}
      >
        <header>
          <div>
            <p className="api-input-kicker">
              실행 중 입력 · {context ? `${context} · ` : ""}
              {request.index + 1}/{request.totalSteps}단계
            </p>
            <h2 id="api-input-title">{request.label ?? request.name}</h2>
          </div>
        </header>
        {/* The first step has nothing before it to report on. */}
        <p>{request.index > 0 ? "앞 단계까지 실행했습니다. " : ""}이 단계의 API를 호출하기 전에 값을 입력하세요.</p>
        <p className="api-input-note">이번 실행에만 쓰고 시나리오에는 저장하지 않습니다. 요청에 들어간 값은 실행 결과에 보입니다.</p>
        <label>
          <span className="api-input-label-row">
            입력값<span className="api-input-type">{typeName[request.type]}</span>
            <span className={`api-input-required${request.required ? " is-required" : ""}`}>{request.required ? "필수" : "선택"}</span>
          </span>
          <input
            autoFocus
            aria-label={request.label ?? request.name}
            autoComplete={isSecretInput(request) ? "new-password" : "off"}
            type={request.type === "number" ? "number" : request.type === "string" && isSecretInput(request) ? "password" : "text"}
            step={request.type === "number" ? "any" : undefined}
            value={value}
            disabled={submitting}
            placeholder={request.type === "string" ? "값 입력" : `${request.type} JSON 입력`}
            onChange={event => setValue(event.target.value)}
          />
        </label>
        {error && (
          <p className="api-warning" role="alert">
            {error}
          </p>
        )}
        <footer className="api-actions">
          <button type="button" disabled={submitting} onClick={onCancel}>
            실행 중단
          </button>
          <button type="submit" className="api-primary" disabled={submitting}>
            {submitting ? "전달 중…" : "입력 완료 · 계속"}
          </button>
        </footer>
      </form>
    </div>
  );
}
