// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatCollaborationCanvas } from "@/components/chat-shell/ChatCollaborationCanvas";
import { CollaborationCanvasProvider } from "@/components/chat-shell/collaboration-canvas-context";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useEffect } from "react";
import { useCollaborationCanvas } from "@/components/chat-shell/collaboration-canvas-context";

function OpenBlankCanvas() {
  const { openCanvas } = useCollaborationCanvas();
  useEffect(() => {
    openCanvas();
  }, [openCanvas]);
  return null;
}

/**
 * Repro for dogfood P1: kind strip nested under drawer Tabs must still switch
 * kinds (Base UI nested Tabs previously swallowed strip clicks).
 */
describe("ChatCollaborationCanvas kind strip", () => {
  it("switches kind while nested under drawer Tabs", () => {
    render(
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

    expect(screen.getByText(/Image canvas/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Browser" }));

    expect(screen.getByRole("button", { name: "Browser" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.queryByText(/Image canvas/i)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Loading Browser stage|No browser sessions|Browser stage/i)
    ).toBeInTheDocument();
  });
});
