import { describeCheck, linkedValueLabel, type Json, type Scenario } from "../../../../core/shared/scenario";
import type { ApiScenarioResult } from "../../../../core/shared/workspace";
import { atPointer } from "../../../../core/variables";
import { isSecretInput } from "../../../features/api-testing/submit-run-input/lib/secret-input";

type RunStep = ApiScenarioResult["steps"][number];
type Expectation = NonNullable<Scenario["steps"][number]["expect"]>[number];
const masked = "●●●●";
const maxPayload = 2_000;
const maxActual = 80;

// Credentials never leave the screen in a copied report: whatever is named like one is hidden, wherever it appears.
const isSecretName = (name: unknown): boolean =>
  typeof name === "string" && (isSecretInput({ name }) || /^((proxy-)?authorization|(set-)?cookie2?)$/i.test(name));
function maskJson(value: Json | undefined): Json | undefined {
  if (Array.isArray(value)) return value.map(item => maskJson(item) as Json);
  if (value && typeof value === "object") {
    // Multipart fields and settings lists carry the name beside the value: { name: "password", value: "…" }.
    const named = isSecretName(value.name) || isSecretName(value.key);
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, isSecretName(key) || (named && key === "value") ? masked : maskJson(item)]),
    ) as Json;
  }
  return value;
}
const maskHeaders = (headers: Record<string, string> = {}) =>
  Object.fromEntries(Object.entries(headers).map(([key, value]) => [key, isSecretName(key) ? masked : value]));
/** Hides query values and `{path}` variables named like a secret. */
function maskUrl(url: string, path: string): string {
  const [address, query] = url.split("?");
  const segments = address.split("/");
  const template = path.split("/");
  template.forEach((part, index) => {
    // Counted from the end: the server address may add segments in front.
    const at = segments.length - template.length + index;
    if (at >= 0 && [...part.matchAll(/\{([^}]+)\}/g)].some(match => isSecretName(match[1]))) segments[at] = masked;
  });
  const shownQuery = query?.split("&").map(pair => {
    const name = pair.split("=")[0];
    return isSecretName(decodeURIComponent(name.replace(/\+/g, " "))) ? `${name}=${masked}` : pair;
  });
  return `${segments.join("/")}${shownQuery ? `?${shownQuery.join("&")}` : ""}`;
}
/** One failed check in words, hiding values the same way as the body or header they come from. */
function failedCheck(step: RunStep, expectation: Expectation | undefined, actual: string | undefined, scenario: Scenario): string {
  let shownExpectation = expectation;
  let shownActual = actual;
  if (expectation && expectation.source !== "status") {
    const secret =
      expectation.source === "header" ? isSecretName(expectation.header) : (expectation.pointer ?? "").split("/").some(isSecretName);
    if (expectation.value !== undefined && !linkedValueLabel(scenario, expectation.value))
      shownExpectation = { ...expectation, value: secret ? masked : maskJson(expectation.value) };
    if (secret) shownActual = actual === undefined || actual === "없음" ? actual : masked;
    else if (expectation.source === "body" && actual && /^[[{]/.test(actual)) {
      const found = step.body === undefined ? undefined : maskJson(atPointer(step.body, expectation.pointer ?? ""));
      shownActual = found === undefined ? masked : JSON.stringify(found).slice(0, maxActual);
    }
  }
  const { target, rule } = describeCheck(shownExpectation, scenario);
  return `- ${target} ${rule}${shownActual !== undefined ? ` (실제 ${shownActual})` : ""}`;
}
const show = (value: Json | undefined) => {
  const text = JSON.stringify(maskJson(value), null, 2) ?? "(없음)";
  return text.length > maxPayload ? `${text.slice(0, maxPayload)}\n… (${text.length - maxPayload}자 생략)` : text;
};
const isProblem = (step: RunStep) => Boolean(step.error) || ["failed", "error", "blocked"].includes(step.status.toLowerCase());

/** Plain text for pasting into an agent chat: the first failing step with what was sent, received and expected. Empty when nothing failed. */
export function failureReport(scenario: Scenario, result: ApiScenarioResult): string {
  const failedIndex = result.steps.findIndex(isProblem);
  if (failedIndex < 0) return "";
  const step = result.steps[failedIndex];
  const defined = scenario.steps.find(candidate => candidate.id === step.id);
  const lines = [`시나리오 "${scenario.name}" 실행이 ${failedIndex + 1}단계에서 실패했습니다.`, ""];
  result.steps
    .slice(0, failedIndex)
    .forEach((done, index) => lines.push(`${index + 1}단계 · ${done.name} → ${done.httpStatus ? `HTTP ${done.httpStatus}` : done.status}`));
  lines.push(`${failedIndex + 1}단계 · ${step.name} → 실패${step.httpStatus ? ` (HTTP ${step.httpStatus})` : ""}`, "");
  if (step.error) lines.push(`오류: ${step.error}`, "");
  const failedChecks = (step.checks ?? []).filter(check => !check.passed);
  if (failedChecks.length) {
    lines.push("실패한 검증:");
    for (const check of failedChecks)
      lines.push(failedCheck(step, check.expect === undefined ? undefined : defined?.expect?.[check.expect], check.actual, scenario));
    lines.push("");
  }
  if (step.request)
    lines.push(
      `요청: ${step.request.method.toUpperCase()} ${maskUrl(step.request.url, defined && "path" in defined.api ? defined.api.path : "")}`,
      `헤더: ${JSON.stringify(maskHeaders(step.request.headers))}`,
      `본문: ${show(step.request.body)}`,
      "",
    );
  lines.push(`응답: ${step.httpStatus ? `HTTP ${step.httpStatus}` : "없음"}`, `본문: ${show(step.body)}`);
  // A JWT is a credential under any name.
  return lines.join("\n").replace(/\beyJ[\w-]{8,}(\.[\w-]*)+/g, masked);
}
