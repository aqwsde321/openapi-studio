import { useCallback, useEffect, useId, useState } from "react";
import type { SavedApiScenario, ApiScenarioInputRequest } from "../core/shared/workspace";
import { BrowserWorkspace } from "../browser/workspace";
import { ApiDocumentation } from "./pages/api-testing/ui/ApiDocumentation";
import { ApiTestingProviders } from "./pages/api-testing/ui/ApiTestingProviders";
import { ScenarioWorkspace } from "./pages/api-testing/ui/ScenarioWorkspace";
import { GlobalVariableMenu } from "./features/api-testing/configure-globals";
import { Icon } from "./shared/ui/Icon";
import { tabKeyHandler } from "./shared/ui/tabs";
import { RunInputModal } from "./features/api-testing/submit-run-input";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function StudioApp({ workspace }: { workspace: BrowserWorkspace }) {
  const { project, scope, servers } = workspace.config;
  const bridge = workspace.bridge;
  const [serverIndex, setServerIndex] = useState(workspace.selected);
  const baseUrl = servers[serverIndex].baseUrl;
  const chooseServer = (index: number) => {
    workspace.selectServer(index);
    setServerIndex(index);
  };
  const [tab, setTab] = useState<"docs" | "scenarios">("docs");
  const ids = useId();
  const tabId = (name: string) => `${ids}-tab-${name}`;
  const panelId = (name: string) => `${ids}-panel-${name}`;
  const tabProps = (name: "docs" | "scenarios") => ({
    id: tabId(name),
    role: "tab",
    "aria-selected": tab === name,
    "aria-controls": panelId(name),
    tabIndex: tab === name ? 0 : -1,
    disabled: busy,
    onClick: () => setTab(name),
  });
  const panel = (name: "docs" | "scenarios") => ({ id: panelId(name), role: "tabpanel" as const, "aria-labelledby": tabId(name) });
  const [scenarios, setScenarios] = useState<SavedApiScenario[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runningBusy, setBusy] = useState(false);
  const [projectLoading, setProjectLoading] = useState(false);
  const [projectError, setProjectError] = useState("");
  const busy = runningBusy || projectLoading;
  const [error, setError] = useState("");
  const [pending, setPending] = useState<ApiScenarioInputRequest | null>(null);
  const refresh = useCallback(async () => setScenarios(await bridge.listScenarios(project.id)), [bridge, project.id]);
  const reloadProject = useCallback(async () => {
    setProjectLoading(true);
    setProjectError("");
    try {
      const failures = await workspace.reloadProjectScenarios();
      if (failures.length)
        setProjectError(
          `시나리오 ${failures.length}개를 불러오지 못했습니다. 나머지는 정상 표시되고, 이전에 불러온 파일은 기존 목록을 유지합니다. ${failures.map(failure => `${failure.file}: ${failure.message}${failure.kept ? " (이전 내용 유지)" : ""}`).join(" / ")}`,
        );
    } catch (error) {
      setProjectError(`프로젝트 시나리오를 갱신하지 못했습니다. 기존 목록을 유지합니다. ${message(error)}`);
    } finally {
      setProjectLoading(false);
    }
    await refresh();
  }, [workspace, refresh]);
  useEffect(() => {
    void reloadProject().catch(error => setError(message(error)));
  }, [reloadProject]);
  useEffect(() => {
    if (!busy) {
      setPending(null);
      return;
    }
    const timer = setInterval(() => setPending(workspace.pending?.request ?? null), 100);
    return () => clearInterval(timer);
  }, [busy, workspace]);
  return (
    <ApiTestingProviders projectId={project.id} bridge={bridge}>
      <main className="api-testing-page studio-page">
        <header className="studio-header">
          <div className="studio-identity">
            <span className="studio-mark">
              <Icon name="data_object" size={24} />
            </span>
            <div className="studio-heading">
              <h1>
                {workspace.catalog.title || "API 문서"} {workspace.catalog.version && <small>{workspace.catalog.version}</small>}
              </h1>
            </div>
          </div>
          <div className="studio-header-tools">
            {servers.length > 1 ? (
              <label className="studio-server">
                <span>서버</span>
                <select value={serverIndex} disabled={busy} onChange={event => chooseServer(Number(event.target.value))} title={baseUrl}>
                  {servers.map((server, index) => (
                    <option key={server.baseUrl} value={index}>
                      {server.name === server.baseUrl ? server.name : `${server.name} · ${server.baseUrl}`}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <code className="studio-endpoint" title={baseUrl}>
                {baseUrl}
              </code>
            )}
            <GlobalVariableMenu projectId={project.id} bridge={bridge} disabled={busy} />
          </div>
        </header>
        <div className="studio-tabs">
          <div
            role="tablist"
            aria-label="작업 탭"
            className="studio-tablist"
            onKeyDown={tabKeyHandler(["docs", "scenarios"] as const, tab, setTab)}
          >
            <button type="button" {...tabProps("docs")}>
              <Icon name="data_object" size={16} />
              API 문서 <small>{workspace.catalog.operations.length}</small>
            </button>
            <button type="button" {...tabProps("scenarios")}>
              <Icon name="play_circle" size={16} />
              시나리오 <small>{scenarios.length}</small>
            </button>
          </div>
          {runningBusy && tab === "docs" && (
            <button type="button" onClick={() => workspace.cancel()}>
              실행 중단
            </button>
          )}
        </div>
        {error && (
          <p className="api-warning" role="alert">
            {error}
          </p>
        )}

        {projectError && (
          <p className="api-warning" role="alert">
            {projectError}
          </p>
        )}
        {tab === "docs" && (
          <ApiDocumentation
            catalog={workspace.catalog}
            scope={scope}
            bridge={bridge}
            baseUrl={baseUrl}
            busy={busy}
            onBusy={setBusy}
            panel={panel("docs")}
          />
        )}
        {tab === "scenarios" && (
          <ScenarioWorkspace
            workspace={workspace}
            scenarios={scenarios}
            selectedId={selectedId}
            busy={runningBusy}
            refreshing={projectLoading}
            onBusy={setBusy}
            onSelect={setSelectedId}
            onReloadProject={reloadProject}
            panel={panel("scenarios")}
          />
        )}
        {pending && (
          <RunInputModal
            key={pending.requestId}
            request={pending}
            scope={scope}
            bridge={bridge}
            onSubmitted={() => setPending(null)}
            onCancel={() => {
              setPending(null);
              workspace.cancel();
            }}
          />
        )}
      </main>
    </ApiTestingProviders>
  );
}
