import { createContext, useContext } from "react";

/** Active plugin Structure page when mounted inside the chat-shell page drawer. */
export type ShellPluginPageScope = {
  nodeId: string;
  pageKind: string;
  path: string | null;
};

const ShellPluginPageContext = createContext<ShellPluginPageScope | null>(null);

export function ShellPluginPageProvider({
  value,
  children,
}: {
  value: ShellPluginPageScope;
  children: React.ReactNode;
}) {
  return (
    <ShellPluginPageContext.Provider value={value}>
      {children}
    </ShellPluginPageContext.Provider>
  );
}

export function useOptionalShellPluginPage(): ShellPluginPageScope | null {
  return useContext(ShellPluginPageContext);
}
