import { globalName, isBearerToken, stepAuth, type Json, type Scenario } from "./scenario";

/** A global a step needs before the run can start: it has no value, or (for auth) it is not a bare token. */
export type GlobalIssue = { step: number; global: string; problem: "missing" | "invalid-token"; message: string };

/** "2단계 · 상품 조회": how pre-run issues name a step. */
export function stepIssueLabel(step: Scenario["steps"][number], index: number): string {
  return `${index + 1}단계 · ${step.name || step.id}`;
}

/**
 * Globals each step uses (auth and {{globals.x}} in its request or checks) that have no value yet.
 * A global extracted by an earlier step counts as available. `setupHint` says where to set a missing one.
 */
export function globalIssues(scenario: Scenario, globals: Record<string, Json>, setupHint: (name: string) => string): GlobalIssue[] {
  const available = new Set(Object.keys(globals).filter(name => globals[name] !== "" && globals[name] !== null));
  const produced = new Set<string>();
  const issues = new Map<string, GlobalIssue>();
  const add = (issue: GlobalIssue) => issues.set(issue.message, issue);
  scenario.steps.forEach((step, index) => {
    const label = stepIssueLabel(step, index);
    const auth = stepAuth(scenario, step);
    if (auth) {
      const name = globalName(auth);
      if (!available.has(name))
        add({
          step: index + 1,
          global: name,
          problem: "missing",
          message: `${label}: 인증 전역변수 '${name}' 값이 없습니다. ${setupHint(name)}`,
        });
      else if (!produced.has(name) && !isBearerToken(globals[name]))
        add({
          step: index + 1,
          global: name,
          problem: "invalid-token",
          message: `${label}: 인증 전역변수 '${name}'는 Bearer 접두사 없는 토큰 문자열이어야 합니다`,
        });
    }
    for (const match of JSON.stringify([step.request, step.expect]).matchAll(/\{\{globals\.([A-Za-z][A-Za-z0-9_]*)\}\}/g))
      if (!available.has(match[1]))
        add({
          step: index + 1,
          global: match[1],
          problem: "missing",
          message: `${label}: 전역변수 '${match[1]}' 값이 없습니다. ${setupHint(match[1])}`,
        });
    for (const extraction of step.extract)
      if (extraction.target.startsWith("globals.")) {
        available.add(globalName(extraction.target));
        produced.add(globalName(extraction.target));
      }
  });
  return [...issues.values()];
}

/** One entry per missing global with the steps that need it (in order of appearance); other issues as they are. */
export function groupMissingGlobals(issues: GlobalIssue[]): { globals: Array<{ name: string; steps: number[] }>; others: GlobalIssue[] } {
  const globals = new Map<string, number[]>();
  const others: GlobalIssue[] = [];
  for (const issue of issues) {
    if (issue.problem !== "missing") {
      others.push(issue);
      continue;
    }
    const steps = globals.get(issue.global) ?? [];
    if (!steps.includes(issue.step)) steps.push(issue.step);
    globals.set(issue.global, steps);
  }
  return { globals: [...globals].map(([name, steps]) => ({ name, steps })), others };
}
