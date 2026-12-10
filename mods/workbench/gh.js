import { ghCandidates, classifyGhError, graphqlArgs } from "./gh-model.js";

const LIST_TIMEOUT = 60000;

function firstLine(s) {
  return (String(s ?? "").split("\n").map((l) => l.trim()).find((l) => l !== "")) ?? "";
}

export function makeGh({ exec, home }) {
  let ghPath = null;

  async function find() {
    for (const path of ghCandidates(home)) {
      try {
        const r = await exec("test", ["-x", path], {});
        if (r.code === 0) return path;
      } catch {}
    }
    try {
      const r = await exec("/bin/sh", ["-lc", "command -v gh"], {});
      const p = (r.stdout ?? "").trim();
      if (r.code === 0 && p) return p;
    } catch {}
    return null;
  }

  async function run(args, opts = {}) {
    if (!ghPath) ghPath = await find();
    if (!ghPath) {
      return { state: "not-found", stdout: "", message: "", searched: ghCandidates(home) };
    }
    const execOpts = {};
    if (opts.cwd !== undefined) execOpts.cwd = opts.cwd;
    if (opts.timeout !== undefined) execOpts.timeout = opts.timeout;
    let r;
    try {
      r = await exec(ghPath, args, execOpts);
    } catch (e) {
      return { state: "error", stdout: "", message: firstLine(e && e.message ? e.message : e) };
    }
    const state = classifyGhError(r);
    return {
      state,
      stdout: r.stdout ?? "",
      message: state === "ok" ? "" : firstLine(r.stderr),
    };
  }

  async function graphql(query, vars, opts = {}) {
    const r = await run(graphqlArgs(query, vars), { timeout: LIST_TIMEOUT, ...opts });
    if (r.state !== "ok") return r;
    let json;
    try {
      json = JSON.parse(r.stdout);
    } catch {
      return { ...r, state: "error", message: "invalid JSON from gh" };
    }
    if (json && Array.isArray(json.errors) && json.errors.length > 0) {
      return { ...r, state: "error", message: firstLine(json.errors[0] && json.errors[0].message) };
    }
    return { ...r, data: json ? json.data : undefined };
  }

  return { find, run, graphql };
}
