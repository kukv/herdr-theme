// Pull requests のバッジの件数を取るのに要る部分の写し（元は mods/gh-prs/model.js）。
// mod の外のファイルは import できないので写している。scripts/check-shared.sh で元と同じかを確かめる。

export function ghCandidates(home) {
  return [
    "/opt/homebrew/bin/gh",
    "/usr/local/bin/gh",
    `${home}/.local/share/mise/shims/gh`,
    `${home}/.local/bin/gh`,
    "/usr/bin/gh",
  ];
}

export function classifyGhError(r) {
  if (r.code === 0) return "ok";
  if (/gh auth login|not logged in|authentication required/i.test(r.stderr)) return "not-logged-in";
  return "error";
}

export function graphqlArgs(query, vars) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) {
    if (v === null || v === undefined) continue;
    args.push(typeof v === "number" ? "-F" : "-f", `${k}=${v}`);
  }
  return args;
}

export const DEFAULT_EXCLUDE = { owners: ["bright-room-sandbox"] };

export function excludeQualifiers(exclude) {
  const owners = (exclude ?? DEFAULT_EXCLUDE).owners;
  if (!Array.isArray(owners)) return "";
  return owners
    .filter((o) => typeof o === "string")
    .map((o) => o.trim())
    .filter((o) => o !== "" && !/\s/.test(o))
    .map((o) => ` -user:${o}`)
    .join("");
}

export function searchQuery(qualifier, exclude = DEFAULT_EXCLUDE) {
  return "is:pr is:open archived:false " + qualifier + excludeQualifiers(exclude);
}

export const COUNT_QUERY = `query($q:String!){search(type: ISSUE, query: $q, first: 0){issueCount}}`;
