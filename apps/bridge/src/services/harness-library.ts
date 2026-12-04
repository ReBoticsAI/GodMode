/**
 * Harness2 edit library (#865): INDEX entries and EXPERIENCE notes from
 * successful Propose -> Probe -> Compose adoptions.
 *
 * Entries live in the kernel-backed Memory store so the existing memory
 * retrieval and the Memory tab see them. The Experience text stays plain and
 * does not carry probe scores.
 */
import type { AppDatabase } from "../db.js";
import { indexMemory } from "./embeddings/memory-embeddings.js";
import { taskTerms } from "./harness-text.js";

export const HARNESS_INDEX_CATEGORY = "harness_index";
export const HARNESS_EXPERIENCE_CATEGORY = "harness_experience";

export type HarnessLibraryEntry = {
  id: string;
  category: string;
  text: string;
  source: string;
  updatedAt: string;
  score: number;
};

function tail(text: unknown, max: number): string {
  const value = String(text ?? "").trim();
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1)}…`;
}

export function recordHarnessLibrary(
  db: AppDatabase,
  input: {
    agentId: string;
    task: string;
    componentId: string;
    content: string;
    runId: string;
  }
): { indexId: string; experienceId: string } {
  const indexId = `harness-index-${input.runId}`;
  const experienceId = `harness-experience-${input.runId}`;
  const task = tail(input.task, 140);
  const content = tail(input.content, 260);
  const indexText = `Harness INDEX: adopted ${input.componentId} for "${task}". ${content}`;
  const experienceText =
    `Harness EXPERIENCE: "${task}" was blocked before the edit. ` +
    `The adopted ${input.componentId} covered the task after probing. ` +
    `Reuse this pattern for similar tasks.`;

  const insert = db.prepare(
    `INSERT OR IGNORE INTO ai_memories
       (id, scope, chat_id, agent_id, text, category, source, status, enabled)
     VALUES (?, 'global', NULL, ?, ?, ?, 'harness-loop', 'active', 1)`
  );
  insert.run(indexId, input.agentId, indexText, HARNESS_INDEX_CATEGORY);
  insert.run(
    experienceId,
    input.agentId,
    experienceText,
    HARNESS_EXPERIENCE_CATEGORY
  );
  for (const [id, text] of [
    [indexId, indexText],
    [experienceId, experienceText],
  ] as const) {
    try {
      indexMemory(db, null, id, text);
    } catch {
      // Memory rows are the source of truth; FTS may be unavailable.
    }
  }
  return { indexId, experienceId };
}

export function searchHarnessLibrary(
  db: AppDatabase,
  agentId: string,
  task: string,
  limit = 5
): HarnessLibraryEntry[] {
  const capped = Math.min(10, Math.max(1, Math.floor(limit) || 5));
  let rows: Array<Omit<HarnessLibraryEntry, "score">> = [];
  try {
    rows = db
      .prepare(
        `SELECT id, category, text, source, updated_at AS updatedAt
           FROM ai_memories
          WHERE agent_id = ?
            AND status = 'active'
            AND enabled = 1
            AND category IN (?, ?)
          ORDER BY updated_at DESC
          LIMIT 200`
      )
      .all(
        agentId,
        HARNESS_INDEX_CATEGORY,
        HARNESS_EXPERIENCE_CATEGORY
      ) as Array<Omit<HarnessLibraryEntry, "score">>;
  } catch {
    return [];
  }
  const terms = taskTerms(task);
  return rows
    .map((row) => ({
      ...row,
      score: terms.length
        ? terms.filter((term) => row.text.toLowerCase().includes(term)).length /
          terms.length
        : 0,
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        String(b.updatedAt).localeCompare(String(a.updatedAt))
    )
    .slice(0, capped);
}
