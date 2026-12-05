import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { RulesTab } from "@/pages/ai-settings/RulesTab";
import { SkillsTab } from "@/pages/ai-settings/SkillsTab";
import { MemoryTab } from "@/pages/ai-settings/MemoryTab";
import { ArtifactsTab } from "@/pages/ai-settings/ArtifactsTab";
import { ReflectionPanel } from "./ReflectionPanel";
import { ToolsTab } from "@/pages/ai-settings/ToolsTab";
import { HarnessTab } from "@/pages/ai-settings/HarnessTab";
import { useIntelligence, type KnowledgeSubTab } from "@/lib/intelligence-context";
import { KnowledgeAgentScope } from "@/lib/knowledge-agent";

export function KnowledgePanel({ agentId }: { agentId?: string }) {
  const { knowledgeSubTab, setKnowledgeSubTab } = useIntelligence();

  return (
    <KnowledgeAgentScope agentId={agentId}>
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <Tabs
        value={knowledgeSubTab}
        onValueChange={(v) => setKnowledgeSubTab(v as KnowledgeSubTab)}
        className="shrink-0 border-b px-3 pt-2"
      >
        <TabsList variant="line" className="h-8 w-full justify-start">
          <TabsTrigger value="harness" className="text-xs">
            Harness
          </TabsTrigger>
          <TabsTrigger value="rules" className="text-xs">
            Rules
          </TabsTrigger>
          <TabsTrigger value="skills" className="text-xs">
            Skills
          </TabsTrigger>
          <TabsTrigger value="memory" className="text-xs">
            Memory
          </TabsTrigger>
          <TabsTrigger value="artifacts" className="text-xs">
            Artifacts
          </TabsTrigger>
          <TabsTrigger value="reflection" className="text-xs">
            Reflection
          </TabsTrigger>
          <TabsTrigger value="tools" className="text-xs">
            Tools
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <ScrollArea className="min-h-0 flex-1">
        <div className="p-3">
          {knowledgeSubTab === "harness" && <HarnessTab agentId={agentId} />}
          {/* Keep Rules/Skills mounted so in-flight imports can finish and refresh. */}
          <div className={knowledgeSubTab === "rules" ? undefined : "hidden"}>
            <RulesTab visible={knowledgeSubTab === "rules"} />
          </div>
          <div className={knowledgeSubTab === "skills" ? undefined : "hidden"}>
            <SkillsTab visible={knowledgeSubTab === "skills"} />
          </div>
          {knowledgeSubTab === "memory" && <MemoryTab />}
          {knowledgeSubTab === "artifacts" && <ArtifactsTab />}
          {knowledgeSubTab === "reflection" && <ReflectionPanel />}
          {knowledgeSubTab === "tools" && <ToolsTab />}
        </div>
      </ScrollArea>
    </div>
    </KnowledgeAgentScope>
  );
}
