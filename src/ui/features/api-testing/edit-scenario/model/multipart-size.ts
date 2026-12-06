import { stringifyScenario, type Scenario } from "../../../../../core/shared/scenario";
import type { Multipart } from "../../../../../core/shared/multipart";

export function checkMultipartSize(scenario: Scenario, stepId: string, multipart: Multipart): void {
  const source = stringifyScenario({ ...scenario, steps: scenario.steps.map(step =>
    step.id === stepId ? { ...step, request: { ...step.request, body: undefined, multipart } } : step) });
  if (new TextEncoder().encode(source).byteLength > 1_000_000)
    throw new Error("첨부 내용을 포함한 시나리오 YAML은 1MB 이하만 저장할 수 있습니다. 파일 크기를 줄이거나 생성 파일을 사용하세요.");
}
