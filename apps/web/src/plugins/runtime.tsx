import { createElement, Fragment, type ComponentType, type ReactElement, type ReactNode } from "react";
import type {
  GodModeWebPluginApi,
  GodModeWebPluginRegister,
  PluginPageKindDef,
  PluginRedirectDef,
  PluginRootProviderDef,
  PluginRouteDef,
  PluginShellChrome,
  PluginShellSlot,
} from "@godmode/plugin-api";
import { KERNEL_CLIENT_API_VERSION } from "@godmode/plugin-api";
import {
  createRecordApi,
  deleteRecordApi,
  fetchObjectTypes,
  fetchRecord,
  fetchRecords,
  runRecordActionApi,
  updateRecordApi,
} from "@/lib/object-types-api";

export interface LoadedWebPlugin {
  id: string;
  version: string;
  name: string;
  routes: PluginRouteDef[];
  redirects: PluginRedirectDef[];
  pageKinds: PluginPageKindDef[];
  shellChrome: PluginShellChrome[];
  rootProviders: PluginRootProviderDef[];
}

class WebPluginRuntime {
  private readonly plugins: LoadedWebPlugin[] = [];
  private readonly extraRenderers = new Map<string, () => ReactElement>();
  /** Maps page kind → owning plugin id, for error reporting. */
  private readonly kindToPlugin = new Map<string, string>();

  register(manifest: { id: string; version: string; name: string }, registerFn: GodModeWebPluginRegister): void {
    const routes: PluginRouteDef[] = [];
    const redirects: PluginRedirectDef[] = [];
    const pageKinds: PluginPageKindDef[] = [];
    const shellChrome: PluginShellChrome[] = [];
    const rootProviders: PluginRootProviderDef[] = [];

    // Track kind → plugin mapping for error reporting.
    // (Populated after registerFn runs, since kinds are registered during the call.)

    const api: GodModeWebPluginApi = {
      manifest,
      kernel: {
        apiVersion: KERNEL_CLIENT_API_VERSION,
        async listObjectTypes() {
          return (await fetchObjectTypes()) as never;
        },
        async listRecords(objectType, query) {
          const result = await fetchRecords(objectType, query);
          return {
            objectType: result.objectType ?? objectType,
            records: result.records,
            total: result.total,
          } as never;
        },
        async getRecord(objectType, id) {
          return (await fetchRecord(objectType, id)) as never;
        },
        async createRecord(objectType, data) {
          return (await createRecordApi(objectType, data)) as never;
        },
        async updateRecord(objectType, id, data, expectedVersion) {
          return (await updateRecordApi(
            objectType,
            id,
            data,
            expectedVersion
          )) as never;
        },
        async deleteRecord(objectType, id, expectedVersion) {
          await deleteRecordApi(objectType, id, expectedVersion);
        },
        async runAction(objectType, action, input, options) {
          return runRecordActionApi(objectType, action, input, options);
        },
      },
      routes: {
        register(defs) {
          routes.push(...defs);
        },
        redirect(from, to) {
          redirects.push({ from, to });
        },
      },
      pageKinds: {
        register(kinds) {
          pageKinds.push(...kinds);
          for (const k of kinds) {
            const Comp = k.component;
            webPluginRuntime.extraRenderers.set(k.kind, () => createElement(Comp));
            webPluginRuntime.kindToPlugin.set(k.kind, manifest.id);
          }
        },
      },
      shell: {
        contribute(chrome) {
          shellChrome.push(...chrome);
        },
      },
      rootProviders: {
        register(providers) {
          rootProviders.push(...providers);
        },
      },
    };

    registerFn(api);
    this.plugins.push({
      id: manifest.id,
      version: manifest.version,
      name: manifest.name,
      routes,
      redirects,
      pageKinds,
      shellChrome,
      rootProviders,
    });
  }

  allRoutes(): PluginRouteDef[] {
    return this.plugins.flatMap((p) => p.routes);
  }

  allRedirects(): PluginRedirectDef[] {
    return this.plugins.flatMap((p) => p.redirects);
  }

  allShellChrome(): PluginShellChrome[] {
    return this.plugins.flatMap((p) => p.shellChrome);
  }

  shellForSidebar(rightSidebar: string | null | undefined): ComponentType | null {
    return this.shellForSlot(rightSidebar, "right");
  }

  shellForSlot(
    rightSidebar: string | null | undefined,
    slot: PluginShellSlot
  ): ComponentType | null {
    if (!rightSidebar) return null;
    for (const p of this.plugins) {
      for (const c of p.shellChrome) {
        const chromeSlot = c.slot ?? "right";
        if (c.rightSidebar === rightSidebar && chromeSlot === slot) return c.component;
      }
    }
    return null;
  }

  wrapWithRootProviders(children: ReactNode): ReactElement {
    let out: ReactNode = children;
    for (const p of this.plugins) {
      for (const provider of p.rootProviders) {
        const Provider = provider.component;
        out = createElement(Provider, null, out);
      }
    }
    return createElement(Fragment, null, out);
  }

  pageElement(kind: string, fallback: () => ReactElement): ReactElement {
    const fn = this.extraRenderers.get(kind);
    return fn ? fn() : fallback();
  }

  loadedIds(): string[] {
    return this.plugins.map((p) => p.id);
  }

  /** Returns the plugin id that owns a page kind, or null if not a plugin kind. */
  pluginForKind(kind: string): string | null {
    return this.kindToPlugin.get(kind) ?? null;
  }

  /** Returns true if the kind is a plugin kind (not a core kind). */
  isPluginKind(kind: string): boolean {
    return this.kindToPlugin.has(kind);
  }

  /** Returns true if the kind is currently registered (plugin loaded). */
  hasKind(kind: string): boolean {
    return this.extraRenderers.has(kind);
  }

  /** Drop a prior web registration so a newer bundle can re-register kinds. */
  unregister(pluginId: string): void {
    const idx = this.plugins.findIndex((p) => p.id === pluginId);
    if (idx < 0) return;
    const [removed] = this.plugins.splice(idx, 1);
    for (const k of removed.pageKinds) {
      this.extraRenderers.delete(k.kind);
      this.kindToPlugin.delete(k.kind);
    }
  }

  getLoadedVersion(pluginId: string): string | null {
    return this.plugins.find((p) => p.id === pluginId)?.version ?? null;
  }
}

export const webPluginRuntime = new WebPluginRuntime();

export type { PluginRouteDef, PluginRedirectDef, PluginShellChrome };
