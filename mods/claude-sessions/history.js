// One session's conversation, newest at the bottom, with Rename and Continue.
import { div, svg } from "gpui-kit";
import { ScrollHandle, TextView, h_flex, v_flex } from "gpui-base";
import { closeOverlay, exec, settings } from "herdr";
import { Rename } from "./rename.js";
import { ask, fail, resume } from "./store.js";

const PAGE = 40;

const stamp = ms => {
  if (!ms) return "";
  const d = new Date(ms);
  const two = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

export class History {
  constructor(cx, { session, overlay }) {
    this.session = session;
    this.overlay = overlay;
    this.limit = PAGE;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.rename = new Rename(cx, (_id, title, cx) => { this.session = { ...this.session, title }; cx.notify(); });
    this.load(cx, true);
  }

  load(cx, toEnd) {
    cx.spawn(async cx => {
      try {
        const had = this.data?.turns.length ?? 0;
        this.data = JSON.parse(await ask("history", this.session.id, String(this.limit)));
        // The child after the turns; loading earlier ones keeps the first turn that was shown in view.
        const at = this.earlier() ? 1 : 0;
        this.scroll.scroll_to_item(toEnd ? at + this.data.turns.length : at + this.data.turns.length - had);
      } catch (error) { this.error = String(error?.message ?? error); }
      cx.notify();
    });
  }

  earlier() { return this.data.total - this.data.turns.length; }

  button(t, id, glyph, text, primary, action) {
    return h_flex().id(id).h(30).px(12).gap(7).flex_none().items_center().rounded(8).border_1()
      .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium().cursor_pointer()
      .hover(s => s.opacity(0.88)).on_click((_e, cx) => action(cx)).child(svg(glyph).size(13)).child(text);
  }

  copyId(cx) {
    cx.spawn(async cx => {
      try {
        const r = await exec("/bin/sh", ["-c", 'printf %s "$1" | pbcopy', "sh", this.session.id]);
        if (r.code !== 0) throw new Error(r.stderr.trim() || "pbcopy failed");
      } catch (error) { fail("Can't copy the session ID", error); return; }
      this.copied = true;
      cx.notify();
      cx.timer.after(1500, cx => { this.copied = false; cx.notify(); });
    });
  }

  // A command run with ! and what it printed, as in a terminal.
  shell(t, part) {
    const box = v_flex().w_full().gap(4).font_family(settings().font_family).text_size(12);
    if (part.shell !== undefined) return box.child(h_flex().w_full().gap(8).items_start()
      .child(div().flex_none().text_color(t.accent).child("!"))
      .child(div().flex_1().min_w(0).text_color(t.foreground).child(part.shell)));
    return box.pl(16)
      .when(Boolean(part.stdout), el => el.child(div().w_full().text_color(t.muted).child(part.stdout)))
      .when(Boolean(part.stderr), el => el.child(div().w_full().text_color(t.blocked).child(part.stderr)))
      .when(!part.stdout && !part.stderr, el => el.child(div().text_color(t.dim).child("(no output)")));
  }

  turn(t, turn) {
    const mine = turn.role === "user";
    return v_flex().flex_none().w_full().gap(6).p(12).rounded(9).when(mine, el => el.bg(t.hover))
      .child(h_flex().gap(8).text_size(11.5)
        .child(div().font_semibold().text_color(mine ? t.accent : t.muted).child(mine ? "You" : "Claude"))
        .child(div().text_color(t.dim).child(stamp(turn.at))))
      .children(turn.parts.map((part, i) => part.text === undefined && !part.tools ? this.shell(t, part) : part.tools
        ? v_flex().w_full().gap(2).children(part.tools.map(tool => h_flex().w_full().min_w(0).gap(6).text_size(11.5).text_color(t.dim)
          .child(div().flex_none().text_color(t.muted).child(tool.name))
          .child(div().flex_1().min_w(0).truncate().child(tool.about))))
        // A typed line break is a line break; Markdown alone would join the lines.
        : div().w_full().text_size(13).text_color(t.foreground).child(
          TextView.markdown(`turn-${turn.n}-${i}`, mine ? part.text.replace(/\n/g, "  \n") : part.text).selectable(true).raw_html(false))));
  }

  body(t) {
    const say = (text, color) => div().p(16).text_size(12.5).text_color(color).child(text);
    if (this.error) return say(`Can't read this session: ${this.error}`, t.blocked);
    if (!this.data) return say("Loading…", t.dim);
    const earlier = this.earlier();
    return v_flex().id("history").flex_1().min_h(0).px(14).py(12).gap(8).overflow_y_scrollbar().track_scroll(this.scroll)
      .when(earlier > 0, el => el.child(h_flex().id("history-earlier").h(30).flex_none().items_center().justify_center().rounded(7)
        .text_size(12).text_color(t.muted).hover(s => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => { this.limit += PAGE; this.load(cx, false); }).child(`Show earlier messages (${earlier})`)))
      .children(this.data.turns.map(turn => this.turn(t, turn)))
      .child(div().h(1).flex_none());
  }

  render(t) {
    const s = this.session;
    return v_flex().id("session-history").size_full().min_h(0).bg(t.popover).text_color(t.foreground)
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        cx.stop_propagation();
        closeOverlay(this.overlay);
      })
      .child(h_flex().flex_none().px(18).py(12).gap(10).items_center().border_b(1).border_color(t.border)
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(this.rename.id ? this.rename.field(14)
            : div().min_w(0).truncate().text_size(15).font_semibold().child(s.title))
          .child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(`${s.cwd} · ${stamp(s.updated)}`))
          .child(h_flex().id("history-id").gap(6).items_center().text_size(11.5).text_color(t.dim).cursor_pointer()
            .hover(x => x.text_color(t.foreground)).tooltip("Copy session ID").on_click((_e, cx) => this.copyId(cx))
            .child(div().min_w(0).truncate().child(`Session ID: ${s.id}`))
            .when(Boolean(this.copied), el => el.child(div().flex_none().text_color(t.accent).child("Copied")))))
        .when(!this.rename.id, el => el.child(this.button(t, "history-rename", "mods/workspace-chrome/square-pen.svg", "Rename", false,
          cx => this.rename.start(s.id, this.session.title, cx))))
        .child(s.live
          ? this.button(t, "history-continue", "mods/workspace-chrome/terminal.svg", "Go to terminal", true, () => resume(s.id, this.overlay))
          : this.button(t, "history-continue", "mods/claude-sessions/play.svg", "Continue", true, () => resume(s.id, this.overlay))))
      .child(this.body(t));
  }
}
