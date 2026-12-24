import { type ComponentType } from "react";

/**
 * swagger-ui ships no types for its plugin APIs: wrapped components get their own props merged with
 * the whole system (selectors, actions, getComponent), and spec data arrives as Immutable.js values.
 * Those stay deliberately loose behind this one alias.
 */
export type SwaggerUntyped = any;

export type SwaggerMap = {
  get: (key: string, notSetValue?: unknown) => unknown;
  keySeq?: () => { toArray: () => unknown[] };
  toJS?: () => unknown;
};

export type SwaggerSystem = {
  getComponent: (name: string) => SwaggerComponent;
  authActions: { showDefinitions: (definitions: unknown) => unknown };
  authSelectors: { definitionsToAuthorize: () => unknown };
  layoutActions: { show: (key: string[], shown: boolean) => void; updateFilter: (filter: string) => void };
  specActions: {
    changeParam: (pathMethod: string[], name: string, location: string, value: unknown) => unknown;
    changeParamByIdentity: (pathMethod: string[], parameter: SwaggerMap, value: unknown) => unknown;
    execute: (args: { path: string; method: string }) => unknown;
    setRequest: (path: string, method: string, request: Record<string, unknown>) => unknown;
    setMutatedRequest?: (path: string, method: string, request: Record<string, unknown>) => unknown;
    setResponse: (path: string, method: string, response: Record<string, unknown>) => unknown;
  };
  specSelectors: {
    taggedOperations: () => SwaggerMap;
    operationWithMeta: (path: string, method: string) => SwaggerMap;
    parameterValues: (pathMethod: string[], isXml?: boolean) => SwaggerMap;
  };
  oas3Selectors?: {
    requestBodyValue: (path: string, method: string) => unknown;
    requestContentType: (path: string, method: string) => unknown;
    /** Optional form fields whose "Send empty value" is ticked. */
    requestBodyInclusionSetting: (path: string, method: string) => unknown;
  };
  oas3Actions?: { setRequestBodyValue: (args: { value: string; pathMethod: string[] }) => unknown };
};

export type Selection = { path: string; method: string };
export type SwaggerDeepLinkKey = ["operations-tag", string] | ["operations", string, string];
export type MutableRef<T> = { current: T };
export type SwaggerComponent = ComponentType<SwaggerUntyped>;
