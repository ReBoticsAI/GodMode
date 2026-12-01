import { lazy, Suspense, useMemo } from "react";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { pageElementFor } from "@/lib/page-registry";
import { flattenStructureNodes } from "@/lib/structure-adapters";
import type { StructureNode } from "@/lib/navigation";
import { useStructure } from "@/lib/structure-context";

const RecordListPage = lazy(() =>
  import("@/pages/records/RecordListPage").then((m) => ({
    default: m.RecordListPage,
  }))
);
const RecordFormPage = lazy(() =>
  import("@/pages/records/RecordFormPage").then((m) => ({
    default: m.RecordFormPage,
  }))
);

function PageFallback({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
      <Spinner />
      <span>Loading {label}…</span>
    </div>
  );
}

function StructurePageBody({ node }: { node: StructureNode }) {
  if (node.kind === "record-list") {
    return (
      <Suspense fallback={<PageFallback label={node.label} />}>
        <RecordListPage objectType={node.objectType ?? undefined} />
      </Suspense>
    );
  }
  if (node.kind === "record-form") {
    return (
      <Suspense fallback={<PageFallback label={node.label} />}>
        <RecordFormPage objectType={node.objectType ?? undefined} />
      </Suspense>
    );
  }
  return pageElementFor(node.kind);
}

function StructureTabGroup({ node }: { node: StructureNode }) {
  const tabs = node.tabs ?? [];
  if (tabs.length === 0) return <StructurePageBody node={node} />;
  return (
    <Tabs
      defaultValue={tabs[0]?.value ?? "main"}
      className="flex min-h-0 flex-1 flex-col"
    >
      <TabsList
        variant="line"
        className="h-auto w-full min-w-0 flex-nowrap justify-start overflow-x-auto overflow-y-hidden px-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.value}
            value={tab.value}
            className="text-xs"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent
          key={tab.value}
          value={tab.value}
          className="m-0 min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-4"
        >
          {pageElementFor(tab.kind)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

/**
 * Renders a plugin-owned or custom structure page inside the shell drawer.
 * Plugin page kinds register at runtime; group nodes render their tab strip.
 */
export function ShellStructurePage({ nodeId }: { nodeId: string }) {
  const { nodes } = useStructure();
  const node = useMemo(
    () => flattenStructureNodes(nodes).find((item) => item.id === nodeId) ?? null,
    [nodeId, nodes]
  );

  if (!node) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        This page is no longer available.
      </p>
    );
  }

  if (node.tabs?.length) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <StructureTabGroup node={node} />
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
      <StructurePageBody node={node} />
    </div>
  );
}
