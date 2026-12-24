import type { TabPanelProps } from "../../../shared/ui/tabs";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { SavedApiScenario, ApiScenarioPreview } from "../../../../core/shared/workspace";
import type { RunOptions } from "../../../../core/execution";
import type { BrowserWorkspace } from "../../../../browser/workspace";
import { ScenarioSidebarTree, readLastRun, writeLastRun, runStatusName, type ScenarioLastRun } from "../../../entities/api-testing";
import { useGlobalVariableAccess } from "../../../features/api-testing/configure-globals";
import { ResizeHandle, useStoredWidth } from "../../../shared/ui/ResizeHandle";
import { Icon } from "../../../shared/ui/Icon";
import { filterScenarios, parseRunInputs } from "../model/scenario-workspace";
import { ScenarioDetail } from "./ScenarioDetail";

type Props = {
  workspace: BrowserWorkspace;
  scenarios: SavedApiScenario[];
  selectedId: string | null;
  busy: boolean;
  refreshing: boolean;
  onBusy: (busy: boolean) => void;
  onSelect: (id: string | null) => void;
  onReloadProject: () => Promise<void>;
  /** Tab panel attributes when shown under the work tabs. */
  panel?: TabPanelProps;
};
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Searchable list and selected scenario detail; storage stays in the browser adapter. */
export function ScenarioWorkspace({ workspace, scenarios, selectedId, busy, refreshing, onBusy, onSelect, onReloadProject, panel }: Props) {
  const { scope, project, baseUrl } = workspace.config;
  const bridge = workspace.bridge;
  const globalAccess = useGlobalVariableAccess();
  const current = scenarios.find(item => item.id === selectedId) ?? null;
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(true);
  const [checking, setChecking] = useState(false);
  const [progress, setProgress] = useState<Parameters<NonNullable<RunOptions["onProgress"]>>[0] | null>(null);
  const [running, setRunning] = useState(false);
  // Kept per scenario so switching back shows the last check at once instead of a blank panel.
  const [checkedById, setCheckedById] = useState<Record<string, { source: string; preview: ApiScenarioPreview }>>({});
  const [snapshot, setSnapshot] = useState<ScenarioLastRun | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  // Why the last run or refresh failed; it stays until the next one starts.
  const [error, setError] = useState("");
  // Why the current YAML cannot be checked; kept apart because a run ends with a check that would wipe its error.
  const [checkError, setCheckError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const columns = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  const [width, setWidth] = useStoredWidth("scenario-list");
  const checked = current ? checkedById[current.id] : undefined;
  const preview = checked && checked.source === current?.source ? checked.preview : null;
  // Read synchronously on a switch so the previous result never flashes away for a frame.
  const lastRun = useMemo(
    () => (current ? readLastRun(scope.projectId, scope.environmentId, current.id) : null),
    [current?.id, scope.projectId, scope.environmentId, snapshot],
  );
  const shown = snapshot?.preview.scenario.id === current?.id ? snapshot : lastRun;
  const selectedSnapshot =
    shown?.preview.scenario.id === current?.id && (!current?.sourceUrl || shown?.source === current.source) ? shown : null;
  const filtered = useMemo(() => filterScenarios(scenarios, query, baseUrl), [scenarios, query, baseUrl]);
  const catalogs = useMemo(() => ({ [scope.serverId]: workspace.catalog }), [scope.serverId, workspace.catalog]);
  const serverNames = useMemo(() => Object.fromEntries(project.servers.map(server => [server.id, server.name])), [project.servers]);
  // Nothing to choose between yet: open the first scenario so the screen is never an empty prompt.
  useEffect(() => {
    if (!selectedId && scenarios.length) onSelect(scenarios[0].id);
  }, [selectedId, scenarios, onSelect]);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    setInputs({});
    setError("");
    setCheckError("");
    setNotice("");
    setSnapshot(current ? readLastRun(scope.projectId, scope.environmentId, current.id) : null);
  }, [current?.id, scope.projectId, scope.environmentId]);
  useEffect(() => {
    if (!current) {
      setChecking(false);
      return;
    }
    if (busy) return;
    let active = true;
    setChecking(true);
    void bridge
      .previewScenario(scope, current.source, {})
      .then(next => {
        if (active) {
          setCheckedById(all => ({ ...all, [current.id]: { source: current.source, preview: next } }));
          setCheckError("");
        }
      })
      .catch(error => {
        if (active) {
          setCheckedById(all => {
            const { [current.id]: _gone, ...rest } = all;
            return rest;
          });
          setCheckError(errorText(error));
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [bridge, scope, current?.id, current?.source, globalAccess.revision, revision, busy]);
  // Check the other scenarios in the background so opening one never shows an empty body first.
  useEffect(() => {
    if (busy) return;
    let active = true;
    void (async () => {
      for (const item of scenarios) {
        if (!active) return;
        if (item.id === current?.id || checkedById[item.id]?.source === item.source) continue;
        try {
          const next = await bridge.previewScenario(scope, item.source, {});
          if (active)
            setCheckedById(all =>
              all[item.id]?.source === item.source ? all : { ...all, [item.id]: { source: item.source, preview: next } },
            );
        } catch {
          /* The scenario shows its own error when opened. */
        }
      }
    })();
    return () => {
      active = false;
    };
    // checkedById is read only to skip finished ones; reacting to it would restart the loop on every result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, scope, scenarios, current?.id, busy, globalAccess.revision]);
  const run = useCallback(async () => {
    if (!current || busy || checking || current.draft) return;
    onBusy(true);
    setRunning(true);
    setProgress(null);
    setError("");
    try {
      const ready = await bridge.previewScenario(scope, current.source, {});
      setCheckedById(all => ({ ...all, [current.id]: { source: current.source, preview: ready } }));
      // The detail lists these next to the settings that fix them.
      if (ready.issues.length || ready.executionIssues?.length) return;
      const result = await bridge.runScenario(scope, current.source, {}, parseRunInputs(ready.scenario.inputs, inputs), next => {
        if (live.current) setProgress(next);
      });
      const next = { result, preview: ready, source: current.source, bindings: {}, completedAt: new Date().toISOString() };
      writeLastRun(scope.projectId, scope.environmentId, current.id, next);
      if (live.current) {
        setSnapshot(next);
        setNotice(`${current.name} · ${runStatusName(result.status)}`);
        globalAccess.saved();
      }
    } catch (error) {
      if (live.current) setError(errorText(error));
    } finally {
      if (live.current) {
        setRunning(false);
        onBusy(false);
      }
    }
  }, [current, busy, checking, bridge, scope, inputs, onBusy, globalAccess]);
  const refresh = async () => {
    setError("");
    try {
      await onReloadProject();
    } catch (error) {
      setError(errorText(error));
    }
  };
  return (
    <div
      ref={columns}
      className="api-columns api-scenarios api-scenario-run studio-scenarios"
      {...panel}
      style={width === null ? undefined : ({ "--api-list-width": `${width}px` } as CSSProperties)}
    >
      <aside aria-label="저장된 시나리오">
        <input
          aria-label="시나리오 검색"
          placeholder="이름·그룹·설명·API 검색"
          value={query}
          disabled={busy}
          onChange={event => setQuery(event.target.value)}
        />
        <section className="api-sidebar-section">
          <header>
            <button
              type="button"
              className="api-sidebar-section-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded(value => !value)}
            >
              <span className="api-sidebar-section-label">
                시나리오
                <small>
                  {filtered.items.length}
                  {filtered.items.length !== scenarios.length ? ` / ${scenarios.length}` : ""}
                </small>
              </span>
              <Icon name="expand_more" size={16} className="api-sidebar-chevron" />
            </button>
            <button
              type="button"
              className="studio-refresh"
              aria-label="시나리오 새로고침"
              title="서버에 반영된 시나리오를 다시 불러옵니다"
              disabled={busy || refreshing || !workspace.config.scenariosUrl}
              aria-busy={refreshing}
              onClick={() => void refresh()}
            >
              <Icon name="refresh" size={17} />
            </button>
          </header>
          {expanded && (
            <ScenarioSidebarTree
              kind="scenario"
              expandAll={Boolean(query.trim())}
              items={filtered.items}
              reasons={filtered.reasons}
              selectedId={selectedId}
              disabled={busy}
              onSelect={item => {
                onSelect(item.id);
                if (window.matchMedia?.("(max-width: 800px)").matches) setExpanded(false);
              }}
            />
          )}
        </section>
      </aside>
      {current ? (
        <ScenarioDetail
          key={current.id}
          saved={current}
          preview={preview}
          snapshot={selectedSnapshot}
          catalogs={catalogs}
          serverNames={serverNames}
          inputs={inputs}
          busy={busy}
          checking={checking}
          running={running}
          progress={progress}
          error={error || checkError}
          notice={notice}
          onInput={(name, value) => setInputs(previous => ({ ...previous, [name]: value }))}
          onRun={() => void run()}
          onStop={() => workspace.cancel()}
          onRecheck={() => {
            setError("");
            setRevision(value => value + 1);
          }}
        />
      ) : (
        <article className="api-request-panel api-scenario-detail">
          <div className="api-empty">
            <h3>{scenarios.length ? "시나리오를 고르세요" : "연결된 시나리오가 없습니다."}</h3>
            <p>목록에서 고르면 실행 흐름과 최근 결과를 여기서 봅니다.</p>
            {!scenarios.length && (
              <p>
                AI가 만든 YAML을 <code>index.json</code>에 등록하고 <code>scenarios-url</code>로 연결하면 여기에 나타납니다. 작성법은
                docs/scenarios.md를 참고하세요.
              </p>
            )}
          </div>
          {error && (
            <p className="api-warning" role="alert">
              {error}
            </p>
          )}
        </article>
      )}
      <ResizeHandle label="시나리오 목록 폭" container={columns} min={200} max={0.45} onChange={setWidth} />
    </div>
  );
}
