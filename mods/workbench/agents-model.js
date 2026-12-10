// Agents 一覧の純粋なロジック。herdr / gpui-kit には依存しない。

const PRIORITY = ["blocked", "done", "working", "idle"];
const rank = (status) => {
  const i = PRIORITY.indexOf(status);
  return i < 0 ? PRIORITY.length : i;
};

// "space": agents() の順のままスペースごと。"priority": 1 つのグループ（space: null）で、状態の優先度、同じなら seq の大きい順。
export function groupAgents(agents, mode) {
  if (agents.length === 0) return [];
  if (mode === "priority") {
    const rows = [...agents].sort((a, b) => rank(a.status) - rank(b.status) || b.seq - a.seq);
    return [{ space: null, name: "", rows }];
  }
  const groups = new Map();
  for (const a of agents) {
    if (!groups.has(a.space)) groups.set(a.space, { space: a.space, name: a.space_name, rows: [] });
    groups.get(a.space).rows.push(a);
  }
  return [...groups.values()];
}

// 状態が変わってからの経過時間。
export function ageLabel(since, now) {
  if (since === null || since === undefined) return "";
  const seconds = Math.max(0, (now - since) / 1000);
  if (seconds < 60) return "<1m";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

// ペインの名前、無ければ端末のタイトル、それも無ければプログラム名。
export function agentTitle(agent) {
  return [agent.pane_name, agent.title, agent.program?.name].find((s) => typeof s === "string" && s !== "") ?? "";
}
