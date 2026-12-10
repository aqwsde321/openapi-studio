import { memo, useEffect, useMemo, useRef } from "react";
import SwaggerUI from "swagger-ui-react";
import type { ApiCatalog, ApiDocInput, ApiScope, ApiTestingBridge } from "../../../../core/shared/workspace";
import type { OnRunAction } from "../../../shared/model/run-action";
import { type SwaggerSystem, type Selection } from "../model/swagger-types";
import { applyDeepLink, handleSwaggerClick, withoutDeepLink } from "../lib/swagger-deep-link";
import { buildSpec, tagNames } from "../lib/swagger-request";
import { shouldExpandTags } from "../lib/auto-expand";
import { submitMethods, createSwaggerPlugin } from "./swagger-plugin";

const StableSwaggerUI = memo(SwaggerUI);

export function ApiDocumentation({
  catalog,
  scope,
  bridge,
  baseUrl,
  busy,
  onBusy,
  onRunAction,
}: {
  catalog: ApiCatalog | null;
  scope: ApiScope;
  bridge: ApiTestingBridge;
  baseUrl: string;
  busy: boolean;
  onBusy: (value: boolean) => void;
  onRunAction: OnRunAction;
}) {
  const catalogRef = useRef(catalog);
  const baseUrlRef = useRef(baseUrl);
  const bridgeRef = useRef(bridge);
  const scopeRef = useRef(scope);
  const systemRef = useRef<SwaggerSystem | null>(null);
  const docInputsRef = useRef<Record<string, ApiDocInput>>({});
  const selectedRef = useRef<Selection | null>(null);
  const busyRef = useRef(busy);
  catalogRef.current = catalog;
  baseUrlRef.current = baseUrl;
  bridgeRef.current = bridge;
  scopeRef.current = scope;
  busyRef.current = busy;
  useEffect(() => {
    docInputsRef.current = {};
    let live = true;
    void Promise.resolve()
      .then(() => bridge.getDocInputs(scope))
      .then(inputs => {
        if (live) docInputsRef.current = inputs;
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [bridge, scope.projectId, scope.environmentId, scope.serverId]);

  const publishSelection = (selection: Selection | null) => {
    selectedRef.current = selection;
    if (!selection) {
      onRunAction(null);
      return;
    }
    onRunAction({
      disabled: busyRef.current,
      run: () => {
        const current = systemRef.current;
        const selected = selectedRef.current;
        if (current && selected) void current.specActions.execute(selected);
      },
    });
  };
  const plugin = useMemo(
    () =>
      createSwaggerPlugin({
        catalogRef,
        baseUrlRef,
        bridgeRef,
        scopeRef,
        systemRef,
        selectedRef,
        busyRef,
        publishSelection,
        setBusy: onBusy,
        docInputsRef,
      }),
    [],
  );
  const plugins = useMemo(() => [plugin], [plugin]);
  const onComplete = useMemo(
    () => (value: unknown) => {
      const system = (systemRef.current = value as SwaggerSystem);
      const current = catalogRef.current;
      if (current && shouldExpandTags(current.operations.length))
        withoutDeepLink(() => {
          for (const tag of tagNames(system, current)) system.layoutActions.show(["operations-tag", tag], true);
        });
      applyDeepLink(systemRef.current, window.location.hash);
    },
    [],
  );
  const spec = useMemo(() => (catalog ? buildSpec(catalog, baseUrl) : undefined), [baseUrl, catalog]);

  useEffect(() => {
    const handleNavigation = () => applyDeepLink(systemRef.current, window.location.hash);
    window.addEventListener("hashchange", handleNavigation);
    window.addEventListener("popstate", handleNavigation);
    const timer = window.setTimeout(handleNavigation, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", handleNavigation);
      window.removeEventListener("popstate", handleNavigation);
    };
  }, []);

  useEffect(() => {
    return () => {
      onRunAction(null);
      if (busyRef.current) void bridge.cancel(scopeRef.current);
      onBusy(false);
    };
  }, [bridge, onBusy, onRunAction, scope.environmentId, scope.projectId, scope.serverId]);

  return (
    <section className="api-documentation api-swagger-ui" aria-label="API 문서 목록" onClick={handleSwaggerClick}>
      <div className="api-swagger-renderer" data-scroll="light">
        {catalog ? (
          <StableSwaggerUI
            key={`${scope.environmentId}:${scope.serverId}:${baseUrl}:${catalog.importedAt}`}
            spec={spec}
            plugins={plugins}
            onComplete={onComplete}
            // Docs start folded: every rendered operation re-computes on each keystroke in Try it out.
            docExpansion="none"
            // The URL hash is kept by swagger-deep-link (user clicks only); Swagger's own deep linking
            // would also rewrite it whenever search or "expand all" opens tags.
            deepLinking={false}
            filter
            displayRequestDuration
            validatorUrl={null}
            defaultModelsExpandDepth={-1}
            defaultModelExpandDepth={1}
            supportedSubmitMethods={submitMethods}
            showExtensions={false}
            showCommonExtensions={false}
          />
        ) : (
          <div className="api-empty">
            <h2>API 명세를 가져오세요</h2>
            <p>선택한 서버·환경에 API 명세가 없습니다.</p>
          </div>
        )}
      </div>
    </section>
  );
}
