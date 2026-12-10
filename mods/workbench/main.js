import { View, div } from "gpui-kit";
import { props } from "herdr";
import { renderMachinesMenu, renderRail } from "./rail.js";
import { initTop, renderTop } from "./tabs.js";

// role（top / rail / spaces / agents）と menu（machines / space）ごとの描画は、各ファイルが増えたらここに足す。
const ROLES = { top: renderTop, rail: renderRail };
const MENUS = { machines: renderMachinesMenu };

const pick = (table, key) => (typeof key === "string" && Object.hasOwn(table, key) ? table[key] : null);

export default class Workbench extends View {
  init(_props, _cx) {
    const p = props();
    if (!p?.menu && p?.role === "top") initTop(this);
  }

  render(cx) {
    const p = props();
    const draw = p?.menu ? pick(MENUS, p.menu) : pick(ROLES, p?.role);
    return draw ? draw(this, cx) : div();
  }
}
