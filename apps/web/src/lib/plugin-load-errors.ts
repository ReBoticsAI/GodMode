/** Module-level store of plugin load errors, keyed by plugin id. */
const pluginLoadErrors = new Map<string, string>();

if (typeof window !== "undefined") {
  window.addEventListener("godmode:plugin-load-errors", (e) => {
    const detail = (e as CustomEvent<{ errors?: string[] }>).detail;
    if (!detail?.errors) return;
    for (const msg of detail.errors) {
      // Errors are formatted as "PluginName: error message"
      const colonIdx = msg.indexOf(":");
      const name = colonIdx > 0 ? msg.slice(0, colonIdx).trim() : msg;
      const error = colonIdx > 0 ? msg.slice(colonIdx + 1).trim() : msg;
      pluginLoadErrors.set(name, error);
    }
  });
}

export function getPluginLoadError(pluginId: string): string | null {
  return pluginLoadErrors.get(pluginId) ?? null;
}

export function getAllPluginLoadErrors(): Map<string, string> {
  return new Map(pluginLoadErrors);
}