import type { GlobalIssue } from "./preflight";
import { z } from "zod";
import type { Json, Scenario, ScenarioInputRequest } from "./scenario";
import type { ApiDocInput } from "./doc-inputs";
export type { ApiDocInput } from "./doc-inputs";

export const httpUrl = z
  .string()
  .url("http:// 또는 https://로 시작하는 주소를 입력하세요")
  .refine(value => {
    // Runs even when the URL check failed: never let `new URL` throw its English "Invalid URL".
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return false;
    }
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && !url.hash;
  }, "인증정보를 제외한 HTTP(S) 주소를 입력하세요");
export const projectSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(100),
    servers: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            name: z.string().trim().min(1).max(100),
          })
          .strict(),
      )
      .min(1),
    environments: z
      .array(
        z
          .object({
            id: z.string().uuid(),
            name: z.string().trim().min(1).max(100),
            baseUrls: z.record(
              z.string().uuid(),
              httpUrl.refine(v => !new URL(v).search, "기본 주소에 쿼리를 넣을 수 없습니다"),
            ),
          })
          .strict(),
      )
      .min(1),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (new Set(p.servers.map(server => server.name)).size !== p.servers.length)
      ctx.addIssue({ code: "custom", path: ["servers"], message: "프로젝트 내 서버 이름은 중복될 수 없습니다" });
    for (const group of [p.servers, p.environments]) {
      if (new Set(group.map(v => v.id)).size !== group.length) ctx.addIssue({ code: "custom", message: "중복 식별자" });
    }
    for (const e of p.environments) {
      if (p.servers.some(s => !e.baseUrls[s.id]) || Object.keys(e.baseUrls).some(id => !p.servers.some(s => s.id === id)))
        ctx.addIssue({ code: "custom", message: "모든 환경에 서버별 기본 주소가 필요합니다" });
    }
  });
export type ApiProject = z.infer<typeof projectSchema>;
export type ApiParameter = {
  name: string;
  location: string;
  required: boolean;
  description: string;
  type: string;
  style?: string;
  explode?: boolean;
  example?: Json;
};
export type ApiOperation = {
  tags?: string[];
  key: string;
  method: string;
  path: string;
  operationId?: string;
  summary: string;
  description: string;
  tag: string;
  parameters: ApiParameter[];
  bodyRequired: boolean;
  bodyExample?: Json;
  bodySchema?: Json;
  responses: Json;
  warnings: string[];
};
/** `titleChanges`: per operation key, earlier summaries (still possibly used as step names) and the current one. */
export type ApiCatalog = {
  title: string;
  version: string;
  importedAt: string;
  spec?: Json;
  operations: ApiOperation[];
  tags?: Array<{ name: string; description: string }>;
  titleChanges?: Record<string, { from: string[]; to: string }>;
};
export type ApiRequestTrace = { method: string; url: string; headers: Record<string, string>; body?: Json };
/** One response check of a step: `expect` indexes step.expect, absent = automatic 2xx; `actual` only on failure. */
export type ApiCheckResult = { expect?: number; passed: boolean; actual?: string };
export type ApiResponse = {
  status: string;
  httpStatus?: number;
  durationMs: number;
  checks?: ApiCheckResult[];
  request?: ApiRequestTrace;
  headers?: Record<string, string>;
  body?: Json;
  error?: string;
  failure?: {
    kind: "http" | "assertion" | "extraction" | "request" | "input" | "other";
    source?: "status" | "header" | "body";
    operator?: "exists" | "equals" | "contains" | "includes";
  };
  input?: { name: string; provided: boolean };
  inputs?: Array<{ name: string; provided: boolean }>;
};
export type ApiScope = { projectId: string; serverId: string; environmentId: string };
export type ApiProjectScope = Pick<ApiScope, "projectId">;
export type ApiEnvironmentScope = Pick<ApiScope, "projectId" | "environmentId">;
export type ApiGlobal = { name: string; type: string; displayValue: string };
export type SavedApiScenario = {
  id: string;
  name: string;
  source: string;
  sourceUrl?: string;
  bindings: Record<string, string>;
  updatedAt: string;
  draft?: boolean;
  groupPath?: string[];
  tags?: string[];
};
export type ApiSidebarMetadata = { groupPath?: string[]; tags?: string[] };
export type ApiScenarioPreview = { scenario: Scenario; issues: string[]; executionIssues?: GlobalIssue[] };
export type ApiScenarioResult = {
  status: string;
  steps: Array<ApiResponse & { id: string; name: string }>;
  variables: Record<string, Json>;
};
export type ApiScenarioInputRequest = ScenarioInputRequest & { requestId: string };
export type ApiScenarioInputSubmission = {
  requestId: string;
  runId: string;
  stepId: string;
  name: string;
  value: Json;
};
/** Browser adapter contract used by the document and scenario screens. */
export type ApiTestingBridge = {
  getRequestAuth(scope: ApiScope): Promise<string | null>;
  setRequestAuth(scope: ApiScope, variable: string | null): Promise<void>;
  execute(scope: ApiScope, operationKey: string, request: Scenario["steps"][number]["request"]): Promise<ApiResponse>;
  cancel(scope: ApiScope): Promise<void>;
  getDocInputs(scope: ApiScope): Promise<Record<string, ApiDocInput>>;
  forgetDocInput(scope: ApiScope, operationKey: string): Promise<void>;
  listGlobals(scope: ApiProjectScope): Promise<ApiGlobal[]>;
  setGlobals(scope: ApiProjectScope, values: Record<string, string>): Promise<void>;
  setGlobal(scope: ApiProjectScope, name: string, value: Json): Promise<void>;
  deleteGlobal(scope: ApiProjectScope, name: string): Promise<void>;
  listScenarios(projectId: string): Promise<SavedApiScenario[]>;
  previewScenario(scope: ApiEnvironmentScope, source: string, bindings: Record<string, string>): Promise<ApiScenarioPreview>;
  runScenario(
    scope: ApiEnvironmentScope,
    source: string,
    bindings: Record<string, string>,
    inputs: Record<string, Json>,
    onProgress?: import("../execution").RunOptions["onProgress"],
  ): Promise<ApiScenarioResult>;
  submitScenarioInput(scope: ApiEnvironmentScope, submission: ApiScenarioInputSubmission): Promise<void>;
};
