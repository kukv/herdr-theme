import { View, div } from "gpui-kit";
import { props } from "herdr";
import { renderMachinesMenu, renderRail } from "./rail.js";

// role（top / rail / spaces / agents）と menu（machines / space）ごとの描画は、各ファイルが増えたらここに足す。
const ROLES = { rail: renderRail };
const MENUS = { machines: renderMachinesMenu };

const pick = (table, key) => (typeof key === "string" && Object.hasOwn(table, key) ? table[key] : null);

export default class Workbench extends View {
  render(cx) {
    const p = props();
    const draw = p?.menu ? pick(MENUS, p.menu) : pick(ROLES, p?.role);
    return draw ? draw(this, cx) : div();
  }
}
