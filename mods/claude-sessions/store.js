// Talks to sessions.py and Herdr for both views: the sidebar section and the history dialog.
import { appHome, closeOverlay, exec, notify, panes, run, spaces, terminals } from "herdr";

export async function ask(...args) {
  const r = await exec("/usr/bin/python3", [`${appHome()}/mods/claude-sessions/sessions.py`, ...args]);
  if (r.code !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || "sessions.py failed");
  return r.stdout;
}

export const listText = () => ask("list", `${appHome()}/data/claude-sessions/index.json`);

export const fail = (title, error) => notify({ title, body: String(error?.message ?? error), level: "error" });

export function age(ms) {
  const minutes = Math.floor((Date.now() - ms) / 60000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

const opened = new Map();

// Opens the session in a new tab, or goes to the terminal it's already running in:
// two Claudes writing to one session would tangle its history.
export async function resume(id, overlay) {
  if (Date.now() - (opened.get(id) ?? 0) < 5000) return;
  opened.set(id, Date.now());
  try {
    const session = JSON.parse(await listText()).find(s => s.id === id);
    if (!session) throw new Error("The session's file is gone.");
    if (session.live) {
      opened.delete(id);
      const terminal = session.live.terminal;
      if (terminal && panes().some(p => p.terminal === terminal)) run("pane.focus", { terminal });
      else if (terminal && terminals().some(x => x.address === terminal)) run("terminal.peek", { terminal });
      else throw new Error(`It's already running outside Herdr (process ${session.live.pid}). Close it there first.`);
    } else {
      if (!session.exists) throw new Error(`Its folder no longer exists: ${session.cwd}`);
      const here = spaces().filter(s => s.machine === null);
      const space = here.find(s => s.active) ?? here[0];
      const args = { folder: session.cwd, argv: ["claude", "--resume", id] };
      if (space) run("tab.new", { ...args, space: space.id });
      else run("space.new", { ...args, machine: "" });
    }
    if (overlay) closeOverlay(overlay);
  } catch (error) {
    opened.delete(id);
    fail("Can't continue this session", error);
  }
}
