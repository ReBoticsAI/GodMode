import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PUBLIC_TARGETS = [
  "README.md",
  "CONTRIBUTING.md",
  "SECURITY.md",
  "docs/FEATURES.md",
  "docs/README.md",
  "docs/POSITIONING.md",
  "docs/CHAT_FIRST_SHELL.md",
  "docs/NAMING.md",
  "docs/features",
  "docs/architecture",
  "sites/www/README.md",
  "apps/web/src/pages/marketing",
];

const EXEMPT = new Set([
  "docs/vision.md",
  "docs/GRAPH_CHROME.md",
  "docs/ROADMAP_GRAPH_ISOLATION.md",
  "docs/STATE_GRAPH_ISOLATION.md",
  "CHANGELOG.md",
]);

const BANNED = [
  { label: "Control Center", pattern: /\bControl Center\b/g },
  { label: "Digital Body", pattern: /\bDigital Body\b/g },
  { label: "Systems-1 Auto", pattern: /\bSystems-1 Auto\b/gi },
  { label: "Graph-first", pattern: /\bGraph-first\b/gi },
];

function relative(file) {
  return path.relative(root, file).replaceAll("\\", "/");
}

function isExempt(file) {
  const rel = relative(file);
  if (EXEMPT.has(rel)) return true;
  return rel.startsWith("docs/business/references/");
}

function collect(target, files) {
  const full = path.join(root, target);
  if (!fs.existsSync(full)) return;
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
      const child = path.join(full, entry.name);
      if (entry.isDirectory()) {
        collect(path.relative(root, child), files);
      } else if (/\.(md|tsx?|jsx?)$/.test(entry.name) && !isExempt(child)) {
        files.push(child);
      }
    }
    return;
  }
  if (/\.(md|tsx?|jsx?)$/.test(full) && !isExempt(full)) files.push(full);
}

const files = [];
for (const target of PUBLIC_TARGETS) collect(target, files);

const findings = [];
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    for (const rule of BANNED) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(line)) {
        findings.push({
          file: relative(file),
          line: index + 1,
          phrase: rule.label,
          text: line.trim().slice(0, 180),
        });
      }
    }
  }
}

if (findings.length === 0) {
  console.log(`naming audit ok (${files.length} public files)`);
} else {
  console.error(`naming audit found ${findings.length} legacy public phrase(s):`);
  for (const finding of findings) {
    console.error(
      `${finding.file}:${finding.line} ${finding.phrase}: ${finding.text}`
    );
  }
  process.exitCode = 1;
}
