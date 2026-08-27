import { execFileSync } from "node:child_process";

const query = `query($login: String!, $after: String) {
  user(login: $login) {
    projectV2(number: 1) {
      items(first: 100, after: $after) {
        nodes {
          id
          content { ... on Issue { number title } }
          fieldValues(first: 20) {
            nodes {
              ... on ProjectV2ItemFieldSingleSelectValue {
                name
                field { ... on ProjectV2SingleSelectField { name } }
              }
            }
          }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
}`;

const wanted = new Set([677, 681, 683]);
let after = null;
const found = [];
for (let page = 0; page < 10; page++) {
  const args = [
    "api",
    "graphql",
    "-f",
    `query=${query}`,
    "-f",
    "login=ReBoticsAI",
  ];
  if (after) args.push("-f", `after=${after}`);
  const raw = execFileSync("gh", args, { encoding: "utf8" });
  const j = JSON.parse(raw);
  const conn = j.data.user.projectV2.items;
  for (const n of conn.nodes) {
    const num = n.content?.number;
    if (wanted.has(num)) {
      const st = (n.fieldValues.nodes || []).find((x) => x.field?.name === "Status");
      found.push({ id: n.id, number: num, title: n.content.title, status: st?.name ?? null });
    }
  }
  if (!conn.pageInfo.hasNextPage) break;
  after = conn.pageInfo.endCursor;
}
console.log(JSON.stringify(found, null, 2));
