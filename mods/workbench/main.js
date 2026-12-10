import { View, div } from "gpui-kit";
import { props } from "herdr";

// role（top / rail / spaces / agents）ごとの描画は、各ファイルが増えたらここに足す。
const ROLES = {};

export default class Workbench extends View {
  render(cx) {
    const draw = ROLES[props()?.role];
    return draw ? draw(this, cx) : div();
  }
}
