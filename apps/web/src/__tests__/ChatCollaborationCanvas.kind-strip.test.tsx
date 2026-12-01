// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useEffect } from "react";
import { ChatCollaborationCanvas } from "@/components/chat-shell/ChatCollaborationCanvas";
import {
  CollaborationCanvasProvider,
  useCollaborationCanvas,
} from "@/components/chat-shell/collaboration-canvas-context";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

afterEach(() => {
  cleanup();
});

function OpenBlankCanvas() {
  const { openCanvas } = useCollaborationCanvas();
  useEffect(() => {
    openCanvas();
  }, [openCanvas]);
  return null;
}

function renderDrawerCanvas() {
  return render(
    <CollaborationCanvasProvider>
      <OpenBlankCanvas />
      <Tabs defaultValue="canvas">
        <TabsList>
          <TabsTrigger value="page">Page</TabsTrigger>
          <TabsTrigger value="canvas">Canvas</TabsTrigger>
        </TabsList>
        <TabsContent value="canvas">
          <ChatCollaborationCanvas embedded />
        </TabsContent>
      </Tabs>
    </CollaborationCanvasProvider>
  );
}

function kindStrip() {
  return screen.getByRole("group", { name: "Canvas kind" });
}

function sessionTabs() {
  return screen.getByRole("tablist", { name: "Canvas sessions" });
}

/**
 * Dogfood P1: drawer-seeded Image, then stage strip clicks must focus the new
 * stage tab (not leave body on Image via tabs[0] fallback).
 */
describe("ChatCollaborationCanvas kind strip", () => {
  it("switches kind while nested under drawer Tabs", () => {
    renderDrawerCanvas();

    expect(screen.getByText(/Image canvas/i)).toBeInTheDocument();

    fireEvent.click(within(kindStrip()).getByRole("button", { name: "Browser" }));

    expect(
      within(kindStrip()).getByRole("button", { name: "Browser" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(kindStrip()).getByRole("button", { name: "Image" })
    ).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText(/Image canvas/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Loading Browser stage|No browser sessions|Browser stage/i)
    ).toBeInTheDocument();
  });

  it("drawer Image seed then Write focuses Write session tab", () => {
    renderDrawerCanvas();

    fireEvent.click(within(kindStrip()).getByRole("button", { name: "Write" }));

    expect(
      within(kindStrip()).getByRole("button", { name: "Write" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(sessionTabs()).getByRole("tab", { name: "Write" })
    ).toHaveAttribute("aria-selected", "true");
    expect(
      within(sessionTabs()).getByRole("tab", { name: "Untitled" })
    ).toHaveAttribute("aria-selected", "false");
    expect(screen.queryByText(/Image canvas/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Loading Write|Files|Preview|Git|coding workspace/i)
    ).toBeInTheDocument();
  });
});
