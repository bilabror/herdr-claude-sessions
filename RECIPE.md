# Claude sessions

A section for Herdr's sidebar that lists every Claude Code session saved on this computer, newest first. Type to search them, click one to read its conversation, rename it, or press Continue to pick it up again in a new tab.

![Claude sessions](preview.png)

The picture shows the section on the left and the conversation view on the right, with sample data. In use, the conversation opens as a dialog over the window.

## What you see

**The section**, top to bottom:

- A 30px heading, "Sessions" and the count, 11.5px in `dim`.
- A 28px search field on `hover`, with a search icon and "Search sessions".
- A scrolling list of 42px rows. Each has the title (12.5px, `foreground`), and under it the folder's name and the age ("shop · 4m", 11px, `dim`). On the right is a play icon. A running session has a 6px `done` dot before its title and a terminal icon in place of the play icon.
- The first 100 rows, then "Show more".

Narrower than 130px, the section is one clock icon that widens the sidebar to 268px.

**The conversation**, a dialog 860px wide and 85% of the window high:

- A header with the title (15px), the folder and last activity, and the session ID (click to copy), then Rename and a solid Continue button ("Go to terminal" when it's running).
- The messages. Yours sit on `hover` with "You" in `accent`; Claude's have no background. Text is Markdown. Tool calls are one line each: the tool's name and what it was for. Commands run with `!` show in the terminal font with their output under them, errors in `blocked`.
- The last 40 turns, with "Show earlier messages" above them.

## How it behaves

- **Search** filters titles, folders and first messages at once. After 250 ms it also searches what was said; a row found that way shows the matching text in place of its folder. Every word must match. Esc clears it.
- **Click a row** to open its conversation, scrolled to the end. Esc closes it.
- **Rename**: the pencil that shows on hover, or the dialog's button, turns the title into a field. Enter saves, Esc cancels.
- **Continue** opens a tab in the session's folder running `claude --resume <id>`. If the session is already running in Herdr, it goes to that terminal. If it's running elsewhere, or its folder is gone, a notification says so and nothing opens.
- The list refreshes every 10 seconds while the window is visible. Agent statuses (working, blocked, done, idle) aren't shown; a session is running or it isn't.
- Nothing animates.

## Built from

- One block in the sidebar: `{ "id": "claude-sessions", "type": "block", "size": { "weight": 1.4 }, "min": 120, "content": { "mod": "claude-sessions" } }`. `extras/herdr-sessions.json` is a clone of `main` from Herdr 0.1.21 with it added.
- One mod, `claude-sessions`. Without props it's the section; with `props.session` it's the conversation.
  - `main.js`: the section. `history.js`: the conversation. `rename.js`: the name field both use. `store.js`: calls the script and continues sessions.
  - `sessions.py`: `list`, `search`, `history` and `rename`, printing JSON.
- From `herdr`: `exec`, `openOverlay`, `closeOverlay`, `notify`, `panes`, `terminals`, `spaces`, `theme`, `window`. Commands: `tab.new`, `space.new`, `pane.focus`, `terminal.peek`, `layout.resize`.
- Programs: `/usr/bin/python3`, `ps`, `pbcopy` and `claude`. No network.
- Icons: its own `play.svg`; the rest are from `mods/workspace-chrome/`.

## Watch out

- Transcripts are `~/.claude/projects/<folder>/<id>.jsonl`. Files deeper than that belong to sub-agents; leave them out.
- `claude --resume` finds a session by the folder it started in. Use the `cwd` that matches the project folder's name, since a session can change folder later.
- A title is the last `custom-title`, else `ai-title`, else `summary`, else the first message. To rename, append `custom-title` and `agent-name` lines; never rewrite the file.
- Transcripts get big. They only grow, so keep an index with the offset read so far, and skip a last line with no newline.
- Running sessions are in `~/.claude/sessions/*.json`. Check the process is still Claude; `HC_TERMINAL_ID` in its environment is its Herdr terminal.
- User records also hold tool results and tagged text Claude Code adds. Strip those, or they show as things the person said.
- A `!` command is a message that is only `<bash-input>`; its output is one that is only `<bash-stdout>` and `<bash-stderr>`. Match the whole message, since a person can type those tags too.
- Sessions with no real message are left out.
- Messages over 20,000 characters are cut, with a note. Rewound branches show in file order.
- Only this computer's sessions, and only tried on macOS. These are Claude Code's internal files (tried with 2.1.358) and can change.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/claude-sessions` passes.
- The section lists the sessions `claude --resume` offers in their folders, newest first.
- A word said only inside a conversation finds its session.
- A new name shows in the list and in Claude Code after continuing the session.
- Continue opens a tab with the earlier conversation, and on a running session goes to its terminal without opening a second one.
