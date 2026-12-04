import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const docs = path.join(root, "docs");
// Vendored third-party references keep their upstream relative links, which
// point outside the vendored subtree. They are not part of this repo's docs.
const SKIP_DIRS = [path.join(docs, "business", "references")];

function isSkipped(dir) {
  return SKIP_DIRS.some((skip) => dir === skip || dir.startsWith(skip + path.sep));
}

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!isSkipped(full)) walk(full);
    } else if (entry.name.endsWith(".md")) {
      files.push(full);
    }
  }
}
walk(docs);

const broken = [];
const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    let match;
    linkRe.lastIndex = 0;
    while ((match = linkRe.exec(line)) !== null) {
      let target = match[1].trim();
      if (target.startsWith("<") && target.endsWith(">")) {
        target = target.slice(1, -1);
      }
      const title = target.search(/\s+["']/);
      if (title >= 0) target = target.slice(0, title);
      target = target.split("#")[0].trim();
      if (!target) continue;
      if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(target)) continue;
      let decoded = target;
      try {
        decoded = decodeURIComponent(target);
      } catch {
        // keep the raw target
      }
      if (!fs.existsSync(path.resolve(path.dirname(file), decoded))) {
        broken.push({ file: path.relative(root, file), line: i + 1, target });
      }
    }
  }
}

if (broken.length === 0) {
  console.log(`doc links ok (${files.length} files)`);
} else {
  console.error(`broken doc links: ${broken.length}`);
  for (const item of broken) {
    console.error(`${item.file}:${item.line} -> ${item.target}`);
  }
  process.exitCode = 1;
}
