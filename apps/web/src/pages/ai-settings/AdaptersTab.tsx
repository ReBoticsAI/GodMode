import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  fetchAiAdapters,
  fetchBridgeHealth,
  updateAiAdapter,
  type AiAdapter,
} from "@/api";
import { useTenant } from "@/lib/tenant-context";
import { TrainingPanel } from "@/pages/ai-settings/TrainingPanel";

/** Directory path for the Train studio plugin page (godmode-plugin-train). */
const TRAIN_STUDIO_PATH = "/train/train-studio";

export function AdaptersTab() {
  const navigate = useNavigate();
  const { user } = useTenant();
  const [adapters, setAdapters] = useState<AiAdapter[]>([]);
  const [showTraining, setShowTraining] = useState(false);
  const [trainingAllowed, setTrainingAllowed] = useState(true);

  const loadAdapters = useCallback(() => {
    fetchAiAdapters()
      .then((r) => setAdapters(r.adapters))
      .catch(() => setAdapters([]));
  }, []);

  useEffect(() => {
    loadAdapters();
  }, [loadAdapters]);

  useEffect(() => {
    void fetchBridgeHealth()
      .then((h) => {
        const shared = Boolean(h.hub || h.saas);
        if (h.saas) setTrainingAllowed(false);
        else if (shared) setTrainingAllowed(Boolean(user?.isAdmin));
        else setTrainingAllowed(true);
      })
      .catch(() => setTrainingAllowed(true));
  }, [user?.isAdmin]);

  const toggleEnabled = async (adapter: AiAdapter, enabled: boolean) => {
    try {
      const updated = await updateAiAdapter(adapter.id, { enabled });
      setAdapters((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        LoRA adapters load via <code>--lora</code> on llama-server. Enable an adapter here;
        it applies on the next server restart.
      </p>
      {adapters.length === 0 && (
        <p className="text-xs text-muted-foreground">No adapters registered yet.</p>
      )}
      {adapters.map((a) => (
        <div key={a.id} className="rounded-md border px-2 py-1.5 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-medium">{a.name}</span>
            <Badge variant={a.enabled ? "default" : "secondary"} className="text-[10px]">
              {a.enabled ? "on" : "off"}
            </Badge>
            <div className="ml-auto flex items-center gap-1.5">
              <span className="text-[10px] text-muted-foreground">scale {a.default_scale}</span>
              <Switch
                checked={!!a.enabled}
                onCheckedChange={(v) => void toggleEnabled(a, v)}
              />
            </div>
          </div>
          <div className="mt-1 truncate font-mono text-[10px] text-muted-foreground">{a.path}</div>
        </div>
      ))}
      {trainingAllowed ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="w-fit"
              onClick={() => navigate(TRAIN_STUDIO_PATH)}
            >
              Open Train studio
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="w-fit"
              onClick={() => setShowTraining((v) => !v)}
            >
              {showTraining ? "Hide legacy panel" : "Legacy training panel"}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Train / LoRA and Autoresearch live in the Directory Plugins Train studio
            (`godmode-plugin-train`). Install it from Marketplace when missing, then use Open
            Train studio.
          </p>
          {showTraining && (
            <div className="border-t pt-3">
              <TrainingPanel />
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          Host adapter training is not available on GodMode Cloud for tenants.
        </p>
      )}
    </div>
  );
}
