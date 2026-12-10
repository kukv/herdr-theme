// スペースの git 情報。exec は外から渡すので、herdr に依存せずテストできる。

const MAX_RUNNING = 4;

// 実行する git の引数列。folder は cwd として渡すので、引数には入れない。
export function gitArgs(_folder) {
  return [
    ["rev-parse", "--show-toplevel", "--git-common-dir", "--abbrev-ref", "HEAD"],
    ["rev-list", "--left-right", "--count", "@{u}...HEAD"],
  ];
}

const baseName = (path) => path.split(/[\\/]+/).filter(Boolean).pop() ?? "";
const isAbsolute = (path) => /^([\\/]|[A-Za-z]:)/.test(path);

// --git-common-dir からリポジトリ名を出す。.git ならその親の名前（worktree でも元の名前）。
// submodule（.git/modules/<name>）と bare リポジトリ（widgets.git）はその最後の名前で、末尾の .git は外す。
function repoName(common, top) {
  const parts = common.split(/[\\/]+/).filter(Boolean);
  if (!isAbsolute(common) && !parts.includes("modules")) return baseName(top);
  const last = parts.pop() ?? "";
  const name = last === ".git" ? (parts.pop() ?? "") : last;
  return name.replace(/\.git$/, "") || baseName(top);
}

// results は gitArgs の順の ExecResult。
// --git-common-dir はチェックアウト元の中では cwd からの相対（.git、../.git）なので、そのときは toplevel の名前。
// detached HEAD（--abbrev-ref が HEAD）はブランチ無しとして扱う。
export function parseGitInfo(results) {
  const [head, counts] = results;
  if (!head || head.code !== 0) return null;
  const [top = "", common = "", ref = ""] = head.stdout.split("\n").map((s) => s.trim());
  if (!top) return null;
  const repo = repoName(common, top);
  const branch = ref === "HEAD" ? "" : ref;
  let ahead = 0;
  let behind = 0;
  if (counts && counts.code === 0) {
    // 左が upstream だけにあるもの（behind）、右が HEAD だけにあるもの（ahead）。
    const [left, right] = counts.stdout.trim().split(/\s+/).map(Number);
    behind = Number.isFinite(left) ? left : 0;
    ahead = Number.isFinite(right) ? right : 0;
  }
  return { repo, branch, ahead, behind };
}

export function makeGit({ exec }) {
  let running = 0;
  const waiting = [];
  const acquire = () => {
    if (running < MAX_RUNNING) {
      running += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => waiting.push(resolve));
  };
  // 空きを次の待ちにそのまま渡す（running は減らさない）。
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else running -= 1;
  };

  async function info(folder) {
    await acquire();
    try {
      const [first, second] = gitArgs(folder);
      const head = await exec("git", first, { cwd: folder });
      if (head.code !== 0) return null;
      const counts = await exec("git", second, { cwd: folder }).catch(() => null);
      return parseGitInfo([head, counts]);
    } catch {
      return null;
    } finally {
      release();
    }
  }

  return { info };
}
