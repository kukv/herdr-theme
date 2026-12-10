import { test } from "node:test";
import assert from "node:assert/strict";
import { gitArgs, makeGit, parseGitInfo } from "../git.js";

const ok = (stdout) => ({ code: 0, stdout, stderr: "" });
const fail = (stderr) => ({ code: 128, stdout: "", stderr });

test("gitArgs: rev-parse と rev-list の 2 つ", () => {
  assert.deepEqual(gitArgs("/src/widgets"), [
    ["rev-parse", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"],
    ["rev-list", "--left-right", "--count", "@{u}...HEAD"],
  ]);
});

test("parseGitInfo: リポジトリでない", () => {
  assert.equal(parseGitInfo([fail("fatal: not a git repository")]), null);
});

test("parseGitInfo: upstream が無い", () => {
  const r = parseGitInfo([ok("/src/widgets\n/src/widgets/.git\nfeature\n"), fail("fatal: no upstream")]);
  assert.deepEqual(r, { repo: "widgets", branch: "feature", ahead: 0, behind: 0 });
});

test("parseGitInfo: worktree は元のリポジトリ名、rev-list は behind\\tahead", () => {
  const r = parseGitInfo([
    ok("/src/widgets-wt/sorted-raven\n/src/widgets/.git\nworktree-sorted-raven\n"),
    ok("2\t8\n"),
  ]);
  assert.deepEqual(r, { repo: "widgets", branch: "worktree-sorted-raven", ahead: 8, behind: 2 });
});

test("parseGitInfo: --git-common-dir が相対なら toplevel の名前", () => {
  assert.equal(parseGitInfo([ok("/src/widgets\n.git\nmain\n"), ok("0\t0\n")]).repo, "widgets");
  assert.equal(parseGitInfo([ok("/src/widgets\n../.git\nmain\n"), ok("0\t0\n")]).repo, "widgets");
});

test("parseGitInfo: submodule は modules の下の最後の名前", () => {
  const r = parseGitInfo([ok("/src/app/vendor/widgets\n/src/app/.git/modules/vendor/widgets\nmain\n"), ok("0\t0\n")]);
  assert.equal(r.repo, "widgets");
});

test("parseGitInfo: bare リポジトリの worktree は末尾の .git を外す", () => {
  const r = parseGitInfo([ok("/src/wt/feature\n/src/widgets.git\nfeature\n"), ok("0\t0\n")]);
  assert.equal(r.repo, "widgets");
});

test("parseGitInfo: detached HEAD はブランチを出さない", () => {
  const r = parseGitInfo([ok("/src/widgets\n.git\nHEAD\n"), fail("fatal: HEAD does not point to a branch")]);
  assert.deepEqual(r, { repo: "widgets", branch: "", ahead: 0, behind: 0 });
});

test("makeGit は偽の exec で git を cwd 付きで呼ぶ", async () => {
  const calls = [];
  const exec = async (cmd, args, opts) => {
    calls.push([cmd, args, opts]);
    return args[0] === "rev-parse" ? ok("/src/widgets\n/src/widgets/.git\nfeature\n") : ok("1\t3\n");
  };
  const info = await makeGit({ exec }).info("/src/widgets");
  assert.deepEqual(info, { repo: "widgets", branch: "feature", ahead: 3, behind: 1 });
  assert.equal(calls.length, 2);
  assert.ok(calls.every(([cmd, , opts]) => cmd === "git" && opts.cwd === "/src/widgets"));
});

test("makeGit: 1 つ目が失敗なら 2 つ目を呼ばない", async () => {
  const calls = [];
  const exec = async (cmd, args) => {
    calls.push(args[0]);
    return fail("fatal: not a git repository");
  };
  assert.equal(await makeGit({ exec }).info("/src/plain"), null);
  assert.deepEqual(calls, ["rev-parse"]);
});

test("makeGit は exec が reject しても例外を投げず null", async () => {
  const exec = async () => {
    throw new Error("no such folder");
  };
  assert.equal(await makeGit({ exec }).info("/src/missing"), null);
});

test("makeGit: 同時に走る git は 4 つまで", async () => {
  let running = 0;
  let peak = 0;
  const exec = async (_cmd, args) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((r) => setImmediate(r));
    running -= 1;
    return args[0] === "rev-parse" ? ok("/src/widgets\n/src/widgets/.git\nmain\n") : ok("0\t0\n");
  };
  const git = makeGit({ exec });
  const all = await Promise.all(Array.from({ length: 10 }, (_, i) => git.info(`/src/w${i}`)));
  assert.equal(all.length, 10);
  assert.ok(all.every((r) => r?.repo === "widgets"));
  assert.ok(peak <= 4, `peak ${peak}`);
  assert.equal(peak, 4);
});
