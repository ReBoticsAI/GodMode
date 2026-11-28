import { syncGraphMissions } from "@/api";
import { toast } from "sonner";

/**
 * Data-only mission sync after a chat turn. The old Graph Missions UI is
 * retired; keep the backend scoring hook and toast until scoring is retired.
 */
export async function syncMissionsAfterChat(): Promise<void> {
  try {
    const result = await syncGraphMissions();
    for (const a of result.awarded) {
      toast.success(`+${a.points} points`);
    }
  } catch {
    // Mission scoring is best-effort and must never block a chat reply.
  }
}
