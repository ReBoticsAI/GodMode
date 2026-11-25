import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type ChatShellChromeContextValue = {
  directoryOpen: boolean;
  setDirectoryOpen: (open: boolean) => void;
  toggleDirectory: () => void;
  contextOpen: boolean;
  setContextOpen: (open: boolean) => void;
  toggleContext: () => void;
};

const ChatShellChromeContext =
  createContext<ChatShellChromeContextValue | null>(null);

export function ChatShellChromeProvider({ children }: { children: ReactNode }) {
  const [directoryOpen, setDirectoryOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);

  const toggleDirectory = useCallback(() => {
    setDirectoryOpen((open) => !open);
    setContextOpen(false);
  }, []);

  const toggleContext = useCallback(() => {
    setContextOpen((open) => !open);
    setDirectoryOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      directoryOpen,
      setDirectoryOpen,
      toggleDirectory,
      contextOpen,
      setContextOpen,
      toggleContext,
    }),
    [
      directoryOpen,
      toggleDirectory,
      contextOpen,
      toggleContext,
    ]
  );

  return (
    <ChatShellChromeContext.Provider value={value}>
      {children}
    </ChatShellChromeContext.Provider>
  );
}

export function useChatShellChrome() {
  const ctx = useContext(ChatShellChromeContext);
  if (!ctx) {
    throw new Error(
      "useChatShellChrome must be used within ChatShellChromeProvider"
    );
  }
  return ctx;
}

export function useOptionalChatShellChrome() {
  return useContext(ChatShellChromeContext);
}
