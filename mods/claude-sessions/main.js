// Every Claude Code session on this computer: a sidebar section that lists and searches them,
// and a dialog (props.session) with one session's conversation. Both can rename and continue it.
import { View, div, svg } from "gpui-kit";
import { Input, InputState, h_flex, v_flex } from "gpui-base";
import { checking, home, openOverlay, props, run, theme, window } from "herdr";
import { History } from "./history.js";
import { Rename } from "./rename.js";
import { age, ask, listText, resume } from "./store.js";

const SHOWN = 100;

export default class ClaudeSessions extends View {
  init(_props, cx) {
    if (props()?.session) { this.history = new History(cx, props()); return; }
    this.sessions = null;
    this.error = null;
    this.query = "";
    this.found = {};
    this.shown = SHOWN;
    this.input = InputState.new({ placeholder: "Search sessions" });
    this.input.on("change", (_e, cx) => this.search(cx));
    this.handle = cx.focus_handle();
    this.rename = new Rename(cx, (id, title, cx) => {
      this.sessions = this.sessions?.map(s => s.id === id ? { ...s, title } : s);
      cx.notify();
      this.load(cx);
    });
    this.load(cx);
    if (!checking()) cx.timer.every(10000, cx => { if (window()?.visible) this.load(cx); });
  }

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async cx => {
      try {
        const text = await listText();
        if (text !== this.text || this.error) {
          this.text = text;
          this.sessions = JSON.parse(text);
          this.error = null;
        }
      } catch (error) { this.error = String(error?.message ?? error); }
      finally { this.loading = false; }
      cx.notify();
    });
  }

  // Names and folders filter at once; what was said in the sessions follows.
  search(cx) {
    this.query = this.input.value().trim();
    this.shown = SHOWN;
    this.found = {};
    const query = this.query;
    this.searching = query.length > 1;
    cx.notify();
    if (!this.searching) return;
    cx.timer.after(250, cx => {
      if (query !== this.query) return;
      cx.spawn(async cx => {
        let found = {};
        try { found = JSON.parse(await ask("search", query)); } catch (error) { console.log(String(error)); }
        if (query !== this.query) return;
        this.found = found;
        this.searching = false;
        cx.notify();
      });
    });
  }

  matches() {
    const words = this.query.toLowerCase().split(/\s+/).filter(Boolean);
    const all = this.sessions ?? [];
    if (!words.length) return all;
    return all.filter(s => {
      const text = `${s.title} ${s.cwd} ${s.first}`.toLowerCase();
      return words.every(w => text.includes(w)) || s.id in this.found;
    });
  }

  button(t, id, glyph, label, action) {
    return h_flex().id(id).size(22).flex_none().items_center().justify_center().rounded(6)
      .text_color(t.dim).hover(s => s.bg(t.selected).text_color(t.foreground)).cursor_pointer().tooltip(label)
      .on_click((_e, cx) => { cx.stop_propagation(); action(cx); })
      .child(svg(glyph).size(13));
  }

  row(t, s) {
    if (this.rename.id === s.id) return h_flex().h(42).px(2).flex_none().items_center().child(this.rename.field());
    const folder = s.cwd === home() ? "~" : s.cwd.split("/").filter(Boolean).at(-1) ?? s.cwd;
    const detail = this.query && this.found[s.id] ? this.found[s.id] : `${folder} · ${age(s.updated)}`;
    const hovered = this.hovered === s.id;
    return h_flex().id(`session-${s.id}`).h(42).pl(8).pr(4).gap(4).rounded(7).flex_none().items_center()
      .hover(x => x.bg(t.hover)).cursor_pointer().tooltip(`${s.title}\n${s.cwd}`)
      .on_hover((over, cx) => {
        if (over) this.hovered = s.id;
        else if (this.hovered === s.id) this.hovered = null;
        cx.notify();
      })
      .on_click(() => openOverlay({ mod: "claude-sessions", kind: "dialog", width: 860, height: 0.85, props: { session: s } }))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).min_w(0).items_center()
          .when(Boolean(s.live), el => el.child(div().size(6).flex_none().rounded_full().bg(t.done)))
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(s.title)))
        .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(detail)))
      .when(hovered, el => el.child(this.button(t, `rename-${s.id}`, "mods/workspace-chrome/square-pen.svg", "Rename",
        cx => this.rename.start(s.id, s.title, cx))))
      .child(this.button(t, `continue-${s.id}`, s.live ? "mods/workspace-chrome/terminal.svg" : "mods/claude-sessions/play.svg",
        s.live ? "Running: go to its terminal" : "Continue in a new tab", () => resume(s.id)));
  }

  render() {
    const t = theme();
    if (this.history) return this.history.render(t);
    const root = v_flex().id("claude-sessions").size_full().min_h(0).text_size(13)
      .on_size_change((size, cx) => { this.width = size.width; cx.notify(); });
    // Same limit as the other sidebar sections, which fold to a rail of icons.
    if (this.width !== undefined && this.width < 130) return root.items_center().pt(6)
      .child(this.button(t, "sessions-expand", "mods/workspace-chrome/clock.svg", "Claude sessions",
        () => run("layout.resize", { id: "sidebar", px: 268 })));

    const list = this.matches();
    const note = this.error ? `Can't read the sessions: ${this.error}`
      : !this.sessions ? "Loading…"
      : list.length ? null
      : this.query ? (this.searching ? "Searching…" : "No session matches.") : "No Claude sessions yet.";
    return root
      .child(h_flex().h(30).mt(6).px(16).gap(6).flex_none().items_center().text_size(11.5).font_medium().text_color(t.dim)
        .child("Sessions")
        .when(list.length > 0, el => el.child(div().opacity(0.8).child(String(list.length)))))
      .child(h_flex().id("sessions-search").mx(8).mb(4).h(28).px(9).gap(7).flex_none().items_center().rounded(7).bg(t.hover)
        .track_focus(this.handle)
        .on_key_down((e, cx) => {
          if (e.key !== "escape") return;
          cx.stop_propagation();
          this.input.set_value("");
          this.input.blur();
          this.search(cx);
        })
        .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color(t.dim))
        .child(Input.new(this.input).flex_1().min_w(0).h_full().text_size(12.5).text_color(t.foreground)))
      .when(Boolean(note), el => el.child(div().px(16).py(4).text_size(12).text_color(this.error ? t.blocked : t.dim).child(note ?? "")))
      .child(v_flex().id("sessions-list").flex_1().min_h(0).px(8).overflow_y_scrollbar().mode("hover")
        .children(list.slice(0, this.shown).map(s => this.row(t, s)))
        .when(list.length > this.shown, el => el.child(h_flex().id("sessions-more").h(30).flex_none().justify_center().items_center()
          .rounded(7).text_size(12).text_color(t.muted).hover(s => s.bg(t.hover)).cursor_pointer()
          .on_click((_e, cx) => { this.shown += SHOWN; cx.notify(); }).child(`Show more (${list.length - this.shown})`))));
  }
}
