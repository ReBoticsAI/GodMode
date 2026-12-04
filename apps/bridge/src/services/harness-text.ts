/** Shared task-term coverage helpers for the harness loop and library. */

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "before",
  "after",
  "when",
  "then",
  "that",
  "this",
  "from",
  "into",
  "your",
  "have",
  "will",
  "should",
  "must",
  "need",
  "please",
]);

export function taskTerms(task: string): string[] {
  return [
    ...new Set(
      String(task ?? "")
        .toLowerCase()
        .split(/[^a-z0-9_]+/)
        .map((word) => word.trim())
        .filter((word) => word.length > 3 && !STOP_WORDS.has(word))
    ),
  ];
}

export function coverage(task: string, text: string): number {
  const terms = taskTerms(task);
  if (!terms.length) return 0;
  const lower = String(text ?? "").toLowerCase();
  return terms.filter((term) => lower.includes(term)).length / terms.length;
}
