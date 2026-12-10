import { View, div } from "gpui-kit";
import { props } from "herdr";
import { initRail, renderMachinesMenu, renderRail } from "./rail.js";
import { initAgents, renderAgents } from "./agents.js";
import {
  initFolderMenu, initSpaceMenu, initSpaces, renderFolderMenu, renderSpaceMenu, renderSpaces,
} from "./spaces.js";
import { initTop, renderTop } from "./tabs.js";

// role（top / rail / spaces / agents）と menu（machines / space / folder）ごとの描画は、各ファイルが増えたらここに足す。
const ROLES = { top: renderTop, rail: renderRail, spaces: renderSpaces, agents: renderAgents };
const MENUS = { machines: renderMachinesMenu, space: renderSpaceMenu, folder: renderFolderMenu };

const pick = (table, key) => (typeof key === "string" && Object.hasOwn(table, key) ? table[key] : null);

export default class Workbench extends View {
  init(_props, cx) {
    const p = props();
    if (p?.menu === "space") initSpaceMenu(this);
    else if (p?.menu === "folder") initFolderMenu(this);
    else if (!p?.menu && p?.role === "top") initTop(this);
    else if (!p?.menu && p?.role === "rail") initRail(this, cx);
    else if (!p?.menu && p?.role === "spaces") initSpaces(this, cx);
    else if (!p?.menu && p?.role === "agents") initAgents(this, cx);
  }

  render(cx) {
    const p = props();
    const draw = p?.menu ? pick(MENUS, p.menu) : pick(ROLES, p?.role);
    return draw ? draw(this, cx) : div();
  }
}
