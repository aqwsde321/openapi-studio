import { failureReport } from "../../../entities/api-testing/lib/failure-report";
import { useState } from "react";
import type { RunOptions } from "../../../../core/execution";
import { Icon } from "../../../shared/ui/Icon";
import type { ApiCatalog, ApiScenarioPreview, SavedApiScenario } from "../../../../core/shared/workspace";
import { stringifyScenario } from "../../../../core/shared/scenario";
import { groupMissingGlobals, issueGlobal } from "../../../../core/shared/preflight-issues";
import {
  GlobalVariableSetupLink,
  ScenarioSteps,
  completedLabel,
  YamlCode,
  operationForStep,
  runStatusName,
  type ScenarioLastRun,
} from "../../../entities/api-testing";
import { useGlobalVariableAccess } from "../../../features/api-testing/configure-globals";

type Props = {
  saved: SavedApiScenario;
  preview: ApiScenarioPreview | null;
  snapshot: ScenarioLastRun | null;
  catalogs: Record<string, ApiCatalog | null>;
  serverNames: Record<string, string>;
  inputs: Record<string, string>;
  busy: boolean;
  checking: boolean;
  running: boolean;
  progress: Parameters<NonNullable<RunOptions["onProgress"]>>[0] | null;
  error: string;
  notice: string;
  onInput: (name: string, value: string) => void;
  onRun: () => void;
  onStop: () => void;
  onRecheck: () => void;
};

export function ScenarioDetail({
  saved,
  preview,
  snapshot,
  catalogs,
  serverNames,
  inputs,
  busy,
  checking,
  running,
  progress,
  error,
  notice,
  onInput,
  onRun,
  onStop,
  onRecheck,
}: Props) {
  const globalAccess = useGlobalVariableAccess();
  const [focusRequest, setFocusRequest] = useState<{ stepId: string; request: number } | null>(null);
  const [yamlOpen, setYamlOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState("");
  const [reportCopied, setReportCopied] = useState(false);
  const issues = preview?.executionIssues ?? [];
  const canRun = Boolean(preview && !saved.draft && !preview.issues.length && !issues.length);
  const result = snapshot?.result;
  const report =
    result && !running ? failureReport((snapshot?.preview ?? preview)?.scenario ?? ({ name: saved.name, steps: [] } as never), result) : "";
  const yaml = preview
    ? stringifyScenario(preview.scenario, false, step => operationForStep(step, catalogs, {}), serverNames)
    : saved.source;
  const focusStep = (index: number) => {
    const stepId = preview?.scenario.steps[index]?.id;
    if (stepId) setFocusRequest(previous => ({ stepId, request: (previous?.request ?? 0) + 1 }));
  };
  return (
    <article className="api-request-panel api-scenario-detail" aria-label={saved.name}>
      <header className="api-detail-heading">
        <div>
          <h2 title={saved.name}>{saved.name}</h2>
          <p className="api-description">{preview?.scenario.description ?? ""}</p>
        </div>
        <div className="api-actions api-detail-actions">
          {result && !running && (
            <span className={`api-scn-result-badge is-${result.status}`}>
              <strong>{runStatusName(result.status)}</strong>
              {snapshot && <small>{completedLabel(snapshot.completedAt)}</small>}
            </span>
          )}
          {report && (
            <button
              type="button"
              className="api-copy-failure"
              title="실패한 단계의 요청·응답·검증 결과를 복사합니다. 토큰과 비밀번호는 가려집니다."
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(report);
                  setReportCopied(true);
                  setTimeout(() => setReportCopied(false), 2000);
                } catch {
                  setCopyError("복사하지 못했습니다.");
                }
              }}
            >
              <Icon name="content_copy" size={16} />
              {reportCopied ? "복사됨" : "실패 내용 복사"}
            </button>
          )}
          <span className="api-action-group" role="group" aria-label="실행">
            <button type="button" className="api-primary" disabled={busy || checking || !canRun} onClick={onRun}>
              <Icon name="play_arrow" size={16} />
              {running ? "실행 중…" : result ? "다시 실행" : "실행"}
            </button>
          </span>
        </div>
      </header>

      {checking && !preview && <p role="status">시나리오를 확인하는 중…</p>}
      {preview && (
        <>
          <section className="api-run-summary" aria-label="시나리오 실행 준비">
            {!!issues.length && (
              <div role="alert" className="api-warning">
                <strong>실행 전 설정 필요</strong>
                <ul>
                  {(() => {
                    const { globals, others } = groupMissingGlobals(issues);
                    return (
                      <>
                        {globals.map(({ name, steps }) => (
                          <li key={name}>
                            <code>{name}</code> 값 없음
                            {steps.length > 0 && (
                              <>
                                {" "}
                                ·{" "}
                                {steps.map((step, index) => (
                                  <span key={step}>
                                    {index > 0 && "·"}
                                    <button type="button" className="api-issue-step-link" onClick={() => focusStep(step - 1)}>
                                      {step}
                                    </button>
                                  </span>
                                ))}
                                단계
                              </>
                            )}{" "}
                            <GlobalVariableSetupLink onConfigure={globalAccess.open} name={name} />
                          </li>
                        ))}
                        {others.map(issue => (
                          <li key={issue}>
                            {issue}
                            {issueGlobal(issue) && (
                              <>
                                {" "}
                                <GlobalVariableSetupLink onConfigure={globalAccess.open} name={issueGlobal(issue)!} />
                              </>
                            )}
                          </li>
                        ))}
                      </>
                    );
                  })()}
                </ul>
                <button type="button" disabled={busy || checking} onClick={onRecheck}>
                  설정 다시 확인
                </button>
              </div>
            )}
            {saved.draft && (
              <p className="api-run-notice">초안은 아직 실행할 수 없습니다. 원본 YAML의 요청값과 검증을 보완한 뒤 다시 불러오세요.</p>
            )}
            {!!preview.issues.length && (
              <details className="api-run-issues" open>
                <summary>보완이 필요한 항목 {preview.issues.length}개</summary>
                <ul>
                  {preview.issues.map(issue => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              </details>
            )}
            {!!Object.keys(preview.scenario.inputs).length && (
              <fieldset disabled={busy}>
                <legend>실행 입력</legend>
                <p className="api-field-help">실행할 때만 사용하는 값입니다.</p>
                {Object.entries(preview.scenario.inputs).map(([name, definition]) => (
                  <label key={name}>
                    {name}
                    {definition.required ? " *" : ""} · {definition.type}
                    <input
                      aria-label={`시나리오 입력 ${name}`}
                      autoComplete="off"
                      value={inputs[name] ?? ""}
                      onChange={event => onInput(name, event.target.value)}
                    />
                  </label>
                ))}
              </fieldset>
            )}
          </section>
          <ScenarioSteps
            preview={preview}
            result={running ? null : (result ?? null)}
            resultPreview={snapshot?.preview}
            catalogs={catalogs}
            bindings={{}}
            serverNames={serverNames}
            focusRequest={focusRequest}
            running={running}
            progress={progress}
            onStop={() => onStop()}
            onConfigureGlobal={globalAccess.open}
            meta={
              running ? (
                <span role="status">
                  {progress?.completed ?? 0}/{preview.scenario.steps.length} 단계 완료
                </span>
              ) : result ? null : (
                <span>
                  {preview.scenario.steps.length}개 API · {canRun ? "실행 가능" : "설정 필요"}
                </span>
              )
            }
          />
        </>
      )}
      {notice && (
        <p
          role="status"
          className={`api-field-help${running ? " is-stale" : ""}${result && !running && notice.startsWith(saved.name) ? " is-quiet" : ""}`}
        >
          {notice}
        </p>
      )}
      {error && (
        <p className="api-warning" role="alert">
          {error}
        </p>
      )}
      <details className="api-scenario-yaml" onToggle={event => setYamlOpen(event.currentTarget.open)}>
        <summary>YAML 보기</summary>
        {yamlOpen && (
          <>
            <div className="api-scenario-yaml-tools">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(yaml);
                    setCopied(true);
                    setCopyError("");
                  } catch {
                    setCopyError("복사하지 못했습니다. 아래 YAML을 선택해 복사하세요.");
                  }
                }}
              >
                {copied ? "복사됨" : "YAML 복사"}
              </button>
            </div>
            {copyError && <p role="alert">{copyError}</p>}
            <YamlCode label="시나리오 YAML" source={yaml} />
          </>
        )}
      </details>
    </article>
  );
}
