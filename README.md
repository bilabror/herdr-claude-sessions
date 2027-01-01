# Claude sessions for Herdr

A sidebar section for the [Herdr](https://herdr.dev) app that lists every Claude Code session on your Mac.

![The Sessions section beside an open conversation](preview.png)

- **Search** by title, folder or what was said in the conversation.
- **Review** a session's conversation in a dialog.
- **Rename** a session. Claude Code uses the new name too.
- **Continue** a session: a new tab opens in its folder and runs `claude --resume`. A session that is already running takes you to its terminal instead.

## Install

Needs macOS, the Herdr app, Claude Code and `/usr/bin/python3` (`xcode-select --install`). Built with Herdr 0.1.21 and Claude Code 2.1.358.

```sh
git clone https://github.com/bilabror/herdr-claude-sessions.git
cd herdr-claude-sessions
./install.sh
herdr-app do layout.switch '{"name":"herdr-sessions"}'
```

To update, `git pull` and run `./install.sh` again. It keeps your copy of the layout.

`herdr-sessions` (in `extras/`) is a clone of Herdr's `main` layout with one more block, so it doesn't follow Herdr's updates to `main`. To use the section in your own layout, add this block to its sidebar:

```json
{ "id": "claude-sessions", "type": "block", "size": { "weight": 1.4 }, "min": 120, "content": { "mod": "claude-sessions" } }
```

## What it reads and writes

Everything stays on your computer; the mod makes no network requests.

- Reads the transcripts in `~/.claude/projects` and the running sessions in `~/.claude/sessions`.
- Runs `ps` to find which Herdr terminal a running session is in.
- Renaming appends a `custom-title` and an `agent-name` line to the session's transcript.
- Keeps an index (titles, folders, first messages) in `~/.config/herdr-app/data/claude-sessions/`.

These are Claude Code's internal files, so a Claude Code update may need a fix here.

## Remove

Switch to another layout, then delete `layouts/herdr-sessions.json`, `mods/claude-sessions/` and `data/claude-sessions/` from `~/.config/herdr-app`.

## License

[MIT](LICENSE). `extras/herdr-sessions.json` is adapted from Herdr's `main` layout, which is under Herdr's own license (Apache 2.0). `play.svg` is from [Lucide](https://lucide.dev); its notice is next to it.
