// The rename field, used in a sidebar row and in the history dialog's title.
import { Input, InputState, h_flex } from "gpui-base";
import { theme } from "herdr";
import { ask, fail } from "./store.js";

export class Rename {
  // done(id, title, cx) runs once the name is saved.
  constructor(cx, done) {
    this.id = null;
    this.handle = cx.focus_handle();
    this.input = InputState.new({ placeholder: "Session name" });
    this.input.on("submit", (_e, cx) => this.save(cx));
    this.done = done;
  }

  start(id, title, cx) {
    this.id = id;
    this.before = title;
    this.input.set_value(title);
    this.input.set_selected_range({ start: 0, end: title.length });
    this.input.focus();
    cx.notify();
  }

  stop(cx) {
    this.id = null;
    this.input.blur();
    cx.notify();
  }

  save(cx) {
    const { id, before } = this;
    const name = this.input.value().trim();
    if (!id) return;
    this.stop(cx);
    if (!name || name === before) return;
    cx.spawn(async cx => {
      try {
        const { title } = JSON.parse(await ask("rename", id, name));
        this.done(id, title, cx);
      } catch (error) { fail("Can't rename this session", error); }
    });
  }

  field(size = 12.5) {
    const t = theme();
    return h_flex().id("rename-field").flex_1().min_w(0).track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        cx.stop_propagation();
        this.stop(cx);
      })
      .child(Input.new(this.input).w_full().h(28).px(8).rounded(7).border_1().border_color(t.accent)
        .bg(t.background).text_size(size).text_color(t.foreground));
  }
}
