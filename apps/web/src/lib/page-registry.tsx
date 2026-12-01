import type { ReactElement } from "react";
import Home from "@/pages/Home";
import Placeholder from "@/pages/Placeholder";
import TenantCustomPage from "@/pages/TenantCustomPage";
import RecordListPage from "@/pages/records/RecordListPage";
import RecordFormPage from "@/pages/records/RecordFormPage";
import ReleaseSubmissionsPage from "@/pages/ReleaseSubmissionsPage";
import { webPluginRuntime } from "@/plugins/runtime";
import { PluginNotLoadedError } from "@/components/PluginNotLoadedError";
import { getAllPluginLoadErrors } from "@/lib/plugin-load-errors";

/** Core page kinds — plugin domains register additional kinds at runtime. */
export const CORE_PAGE_KINDS = [
  "placeholder",
  "home",
  "custom",
  "record-list",
  "record-form",
  "release-console",
] as const;

export type CorePageKind = (typeof CORE_PAGE_KINDS)[number];

const CORE_RENDERERS: Record<CorePageKind, () => ReactElement> = {
  placeholder: () => <Placeholder />,
  home: () => <Home />,
  custom: () => <TenantCustomPage />,
  "record-list": () => <RecordListPage />,
  "record-form": () => <RecordFormPage />,
  "release-console": () => <ReleaseSubmissionsPage />,
};

export function pageElementFor(kind: string): ReactElement {
  const core = CORE_RENDERERS[kind as CorePageKind];
  if (core) return core();

  // Plugin kind registered and loaded — render normally.
  if (webPluginRuntime.hasKind(kind)) {
    return webPluginRuntime.pageElement(kind, () => CORE_RENDERERS.placeholder());
  }

  // Non-core kind not loaded — show plugin error page.
  const pluginId = webPluginRuntime.pluginForKind(kind);
  const errors = getAllPluginLoadErrors();
  const firstError = errors.size > 0 ? [...errors.values()][0] : null;
  return <PluginNotLoadedError pluginId={pluginId ?? kind} error={firstError} />;
}

/** @deprecated Prefer CORE_PAGE_KINDS + plugin registration; kept for structure editor labels. */
export const PAGE_KINDS = [...CORE_PAGE_KINDS] as const;

export type PageKind = (typeof PAGE_KINDS)[number];