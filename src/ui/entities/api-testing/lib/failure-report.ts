import { describeCheck, type Json, type Scenario } from "../../../../core/shared/scenario";
import type { ApiScenarioResult } from "../../../../core/shared/workspace";
import { isSecretInput } from "../../../features/api-testing/submit-run-input/lib/secret-input";

type RunStep = ApiScenarioResult["steps"][number];
const masked = "●●●●";
const maxPayload = 2_000;

/** Credentials never leave the screen in a copied report: auth/cookie headers and secret-looking body fields. */
function maskJson(value: Json | undefined): Json | undefined {
  if (Array.isArray(value)) return value.map(item => maskJson(item) as Json);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        isSecretInput({ name: key }) || /^(access|refresh)?_?token$/i.test(key) ? masked : maskJson(item),
      ]),
    ) as Json;
  return value;
}
const maskHeaders = (headers: Record<string, string> = {}) =>
  Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key, /^(authorization|cookie|set-cookie|x-api-key)$/i.test(key) ? masked : value]),
  );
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
    for (const check of failedChecks) {
      const { target, rule } = describeCheck(check.expect === undefined ? undefined : defined?.expect?.[check.expect], scenario);
      lines.push(`- ${target} ${rule}${check.actual !== undefined ? ` (실제 ${check.actual})` : ""}`);
    }
    lines.push("");
  }
  if (step.request)
    lines.push(
      `요청: ${step.request.method.toUpperCase()} ${step.request.url}`,
      `헤더: ${JSON.stringify(maskHeaders(step.request.headers))}`,
      `본문: ${show(step.request.body)}`,
      "",
    );
  lines.push(`응답: ${step.httpStatus ? `HTTP ${step.httpStatus}` : "없음"}`, `본문: ${show(step.body)}`);
  return lines.join("\n");
}
