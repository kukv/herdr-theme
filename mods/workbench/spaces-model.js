// Spaces 一覧の純粋なロジック。herdr / gpui-kit には依存しない。

const DEFAULT_COLOR = "accent";
const QUIET_BRANCHES = new Set(["main", "master"]);

// 一覧に出すスペースの名前。名前を付けていなければ、作ったときのディレクトリ名（ホームか空なら ~）。
// Herdr の名前はターミナルの今の場所に付いていくので、worktree に移ると worktree 名になってしまうため。
export function displayName(space, home) {
  if (space.named) return space.name;
  const folder = (space.folder ?? "").replace(/\/+$/, "");
  if (folder === "" || folder === home.replace(/\/+$/, "")) return "~";
  return folder.slice(folder.lastIndexOf("/") + 1);
}

// 行の右に出す git の情報。スペース名で分かるものと main / master は省く。
export function gitTail(spaceName, info) {
  if (!info) return "";
  const parts = [];
  if (info.repo && info.repo !== spaceName) parts.push(info.repo);
  const branch = info.branch;
  if (branch && !QUIET_BRANCHES.has(branch) && !(spaceName && branch.includes(spaceName))) parts.push(branch);
  if (info.ahead > 0) parts.push(`↑${info.ahead}`);
  if (info.behind > 0) parts.push(`↓${info.behind}`);
  return parts.join(" ");
}

// 四角の色（theme の名前か、そのままの色）と頭文字。colors は shared("space.colors")。
export function spaceMark(space, colors, letters) {
  const value = colors && typeof colors === "object" ? colors[space.id] : undefined;
  const color = typeof value === "string" && value !== "" ? value : DEFAULT_COLOR;
  const first = letters ? [...(space.name ?? "")][0] : undefined;
  return { color, letter: first ? first.toUpperCase() : null };
}

// git を走らせるフォルダ。先頭のタブから順に見て最初のターミナルの今の cwd、無ければ folder。
// folder はスペースを作ったときのフォルダで、今の作業場所と違うことがある。別のマシンのスペースは見ない。
export function gitFolder(space, panes) {
  if (space.machine !== null && space.machine !== undefined) return null;
  for (const tab of space.tabs) {
    const cwd = panes.find((p) => p.terminal !== null && p.tab === tab.id && p.cwd)?.cwd;
    if (cwd) return cwd;
  }
  return space.folder || null;
}

// 取り直しの判定に使う今の様子: スペースの並びとフォルダ、working のタブとエージェント。
export function gitWatch(spaces, panes, agents) {
  const key = spaces.map((s) => `${s.id}\u0000${gitFolder(s, panes) ?? ""}`).join("\u0001");
  const working = [
    ...spaces.flatMap((s) => s.tabs.filter((t) => t.status === "working").map((t) => `tab:${t.id}`)),
    ...agents.filter((a) => a.status === "working").map((a) => `agent:${a.address}`),
  ];
  return { key, working };
}

// 最初、スペースの並びやフォルダが変わったとき、何かが working から変わったときに取り直す。
export function needsRefresh(prev, next) {
  if (!prev) return true;
  if (prev.key !== next.key) return true;
  return prev.working.some((id) => !next.working.includes(id));
}

// フォルダ（shared("space.folders")）。壊れた値は空として扱い、欠けた値は既定で埋める。
// 同じスペースが 2 つのフォルダにあれば先のフォルダだけに残す。
export function readFolders(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const folders = [];
  for (const f of value) {
    if (!f || typeof f.id !== "string") continue;
    const spaces = (Array.isArray(f.spaces) ? f.spaces : [])
      .filter((id) => typeof id === "string" && !seen.has(id));
    for (const id of spaces) seen.add(id);
    folders.push({
      id: f.id,
      name: typeof f.name === "string" && f.name !== "" ? f.name : "Folder",
      color: typeof f.color === "string" && f.color !== "" ? f.color : null,
      collapsed: f.collapsed === true,
      spaces,
    });
  }
  return folders;
}

// 閉じられたスペースの id を取り除く。
export function cleanFolders(folders, spaceIds) {
  const alive = new Set(spaceIds);
  return folders.map((f) => ({ ...f, spaces: f.spaces.filter((id) => alive.has(id)) }));
}

// 一覧に描く行: フォルダ（保存順）→ 中のスペース → フォルダの外のスペース（herdr 順）。
// 閉じたフォルダの中は行にしない。
export function visibleRows(spaces, folders) {
  const byId = new Map(spaces.map((s) => [s.id, s]));
  const inFolder = new Set();
  const rows = [];
  for (const folder of folders) {
    const members = folder.spaces.map((id) => byId.get(id)).filter(Boolean);
    for (const s of members) inFolder.add(s.id);
    rows.push({
      kind: "folder", folder, count: members.length,
      active: members.some((s) => s.active), blocked: members.some((s) => s.status === "blocked"),
    });
    if (!folder.collapsed) for (const space of members) rows.push({ kind: "space", space, folder: folder.id });
  }
  for (const space of spaces) if (!inFolder.has(space.id)) rows.push({ kind: "space", space, folder: null });
  return rows;
}

// 選択中のスペースの行。閉じたフォルダの中ならその見出し。無ければ -1。
export function activeRow(rows) {
  return rows.findIndex((r) => (r.kind === "space" ? r.space.active : r.folder.collapsed && r.active));
}

// 列 list の要素 from を、離した要素 to の位置へ動かす（下へは後ろ、上へは前。dropMove と同じ）。
function moveTo(list, from, to) {
  const index = list.indexOf(to);
  const next = list.filter((x) => x !== from);
  next.splice(index, 0, from);
  return next;
}

// スペースをドラッグして離した結果。target は { folder } / { space } / { end: true }。
// order は herdr 本体の並びの目標（フォルダ順に中、その後に外）。何も変わらないなら null。
export function dropSpace(spaces, stored, from, target) {
  const all = spaces.map((s) => s.id);
  if (!all.includes(from) || target.space === from) return null;
  // 閉じられたスペースの id が残っていると herdr の並びの目標がずれるので、先に取り除く。
  const folders = cleanFolders(stored, all);
  const owner = (id) => folders.find((f) => f.spaces.includes(id)) ?? null;
  const looseOf = (fs) => all.filter((id) => !fs.some((f) => f.spaces.includes(id)));
  const source = owner(from);
  const next = folders.map((f) => ({ ...f, spaces: f.spaces.filter((id) => id !== from) }));
  let loose = looseOf(folders).filter((id) => id !== from);

  if (target.folder !== undefined) {
    const dest = next.find((f) => f.id === target.folder);
    if (!dest) return null;
    dest.spaces.push(from);
  } else if (target.space !== undefined) {
    if (!all.includes(target.space)) return null;
    const destOwner = owner(target.space);
    const dest = destOwner ? next.find((f) => f.id === destOwner.id) : null;
    let placed;
    if ((source?.id ?? null) === (destOwner?.id ?? null)) {
      placed = moveTo(destOwner ? destOwner.spaces : looseOf(folders), from, target.space);
    } else {
      placed = [...(dest ? dest.spaces : loose)];
      placed.splice(placed.indexOf(target.space) + 1, 0, from);
    }
    if (dest) dest.spaces = placed;
    else loose = placed;
  } else if (target.end) {
    loose.push(from);
  } else {
    return null;
  }
  return { folders: next, order: [...next.flatMap((f) => f.spaces), ...loose] };
}

// フォルダの見出しをドラッグして離した結果。同じか見つからなければ null。
export function dropFolder(folders, from, to) {
  if (from === to) return null;
  const ids = folders.map((f) => f.id);
  if (!ids.includes(from) || !ids.includes(to)) return null;
  return moveTo(ids, from, to).map((id) => folders.find((f) => f.id === id));
}

// herdr 本体の並びの目標: フォルダ順に中のスペース、その後に外のスペース（herdr 順）。
export function folderOrder(spaces, folders) {
  const all = spaces.map((s) => s.id);
  const inside = folders.flatMap((f) => f.spaces).filter((id) => all.includes(id));
  return [...inside, ...all.filter((id) => !inside.includes(id))];
}

// current を desired にする space.move の列。index は 1 から数えた移動先。
export function orderMoves(current, desired) {
  const list = [...current];
  const moves = [];
  desired.filter((id) => current.includes(id)).forEach((id, i) => {
    if (list[i] === id) return;
    const from = list.indexOf(id);
    list.splice(from, 1);
    list.splice(i, 0, id);
    moves.push({ id, index: i + 1 });
  });
  return moves;
}

// フォルダのメニューの名前の欄。既定の名前のままなら欄は空にし、そのまま打てば名前になるようにする。
export function folderRenameField(folder) {
  const name = folder?.name;
  return { placeholder: "Folder", value: name && name !== "Folder" ? name : "" };
}

export function addFolder(folders, id) {
  return [...folders, { id, name: "Folder", color: null, collapsed: false, spaces: [] }];
}

export function patchFolder(folders, id, patch) {
  return folders.map((f) => (f.id === id ? { ...f, ...patch } : f));
}

export function removeFolder(folders, id) {
  return folders.filter((f) => f.id !== id);
}
