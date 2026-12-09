import { test } from "node:test";
import assert from "node:assert/strict";
import { makeGh } from "../gh.js";
import { ghCandidates } from "../model.js";

const HOME = "/home/octo-user";

// handler(command, args, opts) returns a result, an Error (rejects) or undefined (code 1, empty).
function fakeExec(handler) {
  const calls = [];
  const exec = async (command, args, opts) => {
    calls.push({ command, args, opts });
    const r = handler(command, args, opts);
    if (r instanceof Error) throw r;
    return r ?? { code: 1, stdout: "", stderr: "" };
  };
  return { exec, calls };
}
const ok = (stdout = "") => ({ code: 0, stdout, stderr: "" });
const GH = "/opt/homebrew/bin/gh";
const isTest = (c, a) => c === "test" && a[0] === "-x";

test("find: 最初に test -x が通った候補を返す", async () => {
  const target = ghCandidates(HOME)[1];
  const { exec, calls } = fakeExec((c, a) => (isTest(c, a) && a[1] === target ? ok() : undefined));
  const gh = makeGh({ exec, home: HOME });
  assert.equal(await gh.find(), target);
  assert.equal(calls.length, 2);
});

test("find: 候補が全滅なら command -v gh の stdout を trim して返す", async () => {
  const { exec, calls } = fakeExec((c) => (c === "/bin/sh" ? ok("/x/bin/gh\n") : undefined));
  const gh = makeGh({ exec, home: HOME });
  assert.equal(await gh.find(), "/x/bin/gh");
  const last = calls.at(-1);
  assert.equal(last.command, "/bin/sh");
  assert.deepEqual(last.args, ["-lc", "command -v gh"]);
});

test("find: command -v も空なら null、reject でも null", async () => {
  const a = makeGh({ ...fakeExec(() => undefined), home: HOME });
  assert.equal(await a.find(), null);
  const b = makeGh({ ...fakeExec((c) => (c === "/bin/sh" ? new Error("boom") : undefined)), home: HOME });
  assert.equal(await b.find(), null);
});

test("run: gh が無ければ not-found と searched を返し gh は exec しない", async () => {
  const { exec, calls } = fakeExec(() => undefined);
  const gh = makeGh({ exec, home: HOME });
  const r = await gh.run(["--version"]);
  assert.equal(r.state, "not-found");
  assert.deepEqual(r.searched, ghCandidates(HOME));
  assert.ok(!calls.some((c) => c.command.endsWith("/gh")));
});

test("run: 成功時は ok、cwd と timeout を渡す", async () => {
  const { exec, calls } = fakeExec((c, a) => (isTest(c, a) ? ok() : c === GH ? ok("hi") : undefined));
  const gh = makeGh({ exec, home: HOME });
  const r = await gh.run(["pr", "list"], { cwd: "/w", timeout: 5000 });
  assert.deepEqual(r, { state: "ok", stdout: "hi", message: "" });
  const call = calls.find((c) => c.command === GH);
  assert.deepEqual(call.args, ["pr", "list"]);
  assert.equal(call.opts.cwd, "/w");
  assert.equal(call.opts.timeout, 5000);
});

test("run: gh auth login を含み code 4 なら not-logged-in", async () => {
  const { exec } = fakeExec((c, a) =>
    isTest(c, a) ? ok() : { code: 4, stdout: "", stderr: "\nTo log in, run: gh auth login\nmore" });
  const r = await makeGh({ exec, home: HOME }).run(["x"]);
  assert.equal(r.state, "not-logged-in");
  assert.equal(r.message, "To log in, run: gh auth login");
});

test("run: その他の失敗は error と stderr の 1 行目", async () => {
  const { exec } = fakeExec((c, a) => (isTest(c, a) ? ok() : { code: 1, stdout: "", stderr: "\nfatal: nope\nsecond" }));
  const r = await makeGh({ exec, home: HOME }).run(["x"]);
  assert.equal(r.state, "error");
  assert.equal(r.message, "fatal: nope");
});

test("run: exec が reject したら error と message の 1 行目", async () => {
  const { exec } = fakeExec((c, a) => (isTest(c, a) ? ok() : new Error("timed out\ndetail")));
  const r = await makeGh({ exec, home: HOME }).run(["x"]);
  assert.deepEqual(r, { state: "error", stdout: "", message: "timed out" });
});

test("gh のパスはインスタンス内で覚え、2 回目の run では test -x を呼ばない", async () => {
  const { exec, calls } = fakeExec((c, a) => (isTest(c, a) ? ok() : c === GH ? ok("a") : undefined));
  const gh = makeGh({ exec, home: HOME });
  await gh.run(["a"]);
  await gh.run(["b"]);
  assert.equal(calls.filter((c) => c.command === "test").length, 1);
  const other = makeGh({ exec, home: HOME });
  await other.run(["c"]);
  assert.equal(calls.filter((c) => c.command === "test").length, 2);
});

function ghWith(stdout) {
  const { exec, calls } = fakeExec((c, a) => (isTest(c, a) ? ok() : { code: 0, stdout, stderr: "" }));
  return { gh: makeGh({ exec, home: HOME }), calls };
}

test("graphql: data を取り出し、引数と timeout 60000 を使う", async () => {
  const { gh, calls } = ghWith('{"data":{"x":1}}');
  const r = await gh.graphql("query{a}", { n: 3 });
  assert.equal(r.state, "ok");
  assert.deepEqual(r.data, { x: 1 });
  const call = calls.find((c) => c.command === GH);
  assert.deepEqual(call.args, ["api", "graphql", "-f", "query=query{a}", "-F", "n=3"]);
  assert.equal(call.opts.timeout, 60000);
});

test("graphql: opts で timeout を上書きできる", async () => {
  const { gh, calls } = ghWith('{"data":{}}');
  await gh.graphql("q", {}, { timeout: 1000 });
  assert.equal(calls.find((c) => c.command === GH).opts.timeout, 1000);
});

test("graphql: errors は error と最初のメッセージ", async () => {
  const { gh } = ghWith('{"errors":[{"message":"bad"}]}');
  const r = await gh.graphql("q", {});
  assert.equal(r.state, "error");
  assert.equal(r.message, "bad");
  assert.equal(r.data, undefined);
});

test("graphql: data と errors が両方あれば error", async () => {
  const { gh } = ghWith('{"data":{"x":1},"errors":[{"message":"partial"}]}');
  const r = await gh.graphql("q", {});
  assert.equal(r.state, "error");
  assert.equal(r.message, "partial");
});

test("graphql: JSON でない stdout は error", async () => {
  const { gh } = ghWith("<html>");
  const r = await gh.graphql("q", {});
  assert.equal(r.state, "error");
  assert.equal(r.message, "invalid JSON from gh");
});

test("graphql: run の失敗はそのまま返す", async () => {
  const { exec } = fakeExec(() => undefined);
  const r = await makeGh({ exec, home: HOME }).graphql("q", {});
  assert.equal(r.state, "not-found");
});
