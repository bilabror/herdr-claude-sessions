#!/usr/bin/env python3
"""Reads Claude Code's saved sessions for the claude-sessions mod. Prints JSON.

  sessions.py list <cache file>
  sessions.py search <text>
  sessions.py history <session id> <max turns>
  sessions.py rename <session id> <name>
"""
import glob, json, os, re, subprocess, sys
from datetime import datetime

CONFIG = os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude")
PROJECTS = os.path.join(CONFIG, "projects")
CACHE_VERSION = 2
MAX_TEXT = 20000


def files():
    # Only direct children: deeper files are sub-agents' transcripts.
    return glob.glob(os.path.join(glob.escape(PROJECTS), "*", "*.jsonl"))


def find(sid):
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", sid):
        raise SystemExit("bad session id")
    hits = [f for f in files() if os.path.basename(f) == sid + ".jsonl"]
    if not hits:
        raise SystemExit("session not found")
    return max(hits, key=os.path.getmtime)


def when(rec):
    try:
        return int(datetime.fromisoformat(rec["timestamp"].replace("Z", "+00:00")).timestamp() * 1000)
    except (KeyError, ValueError, AttributeError):
        return None


def raw_text(content):
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "\n\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
    return ""


def shell_part(rec):
    """A command the person ran with ! or its output, as {"shell"} or {"stdout", "stderr"}; else None.

    Claude Code saves each as a message that is nothing but these tags. A message that only
    mentions them is something the person typed."""
    if rec.get("type") != "user" or rec.get("isSidechain"):
        return None
    s = raw_text((rec.get("message") or {}).get("content")).strip()

    def clean(text):
        text = re.sub(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\))", "", text)
        text = text.replace("&lt;", "<").replace("&gt;", ">").replace("&amp;", "&").strip("\n").rstrip()
        return text[:MAX_TEXT] + "\n… (shortened)" if len(text) > MAX_TEXT else text

    m = re.fullmatch(r"<bash-input>(.*)</bash-input>", s, re.S)
    if m:
        return {"shell": clean(m.group(1))}
    m = re.fullmatch(r"<bash-stdout>(.*?)</bash-stdout>\s*(?:<bash-stderr>(.*)</bash-stderr>)?", s, re.S)
    if m:
        return {"stdout": clean(m.group(1)), "stderr": clean(m.group(2) or "")}
    return None


def user_text(rec):
    """What the person typed, without the tags Claude Code wraps around it."""
    if rec.get("isMeta") or rec.get("isSidechain") or rec.get("isCompactSummary"):
        return ""
    shell = shell_part(rec)
    if shell:
        return "! " + shell["shell"] if "shell" in shell else ""
    s = raw_text((rec.get("message") or {}).get("content"))
    s = re.sub(r"<(system-reminder|local-command-caveat|local-command-stdout|local-command-stderr|command-message|task-notification)>.*?</\1>", "", s, flags=re.S)
    name = re.search(r"<command-name>(.*?)</command-name>", s, re.S)
    if name:
        args = re.search(r"<command-args>(.*?)</command-args>", s, re.S)
        return (name.group(1).strip() + " " + (args.group(1).strip() if args else "")).strip()
    s = re.sub(r"</?pasted_content\b[^>]*>", "", s)
    return s.strip()


def parse(line):
    try:
        rec = json.loads(line)
        return rec if isinstance(rec, dict) else None
    except ValueError:
        return None


def scan(path, old):
    """Session facts. Transcripts only grow, so continue from where the last scan ended."""
    st = os.stat(path)
    if old and old["ino"] == st.st_ino and old["offset"] <= st.st_size:
        s = old
        if s["size"] == st.st_size:
            return s
    else:
        s = {"ino": st.st_ino, "offset": 0, "custom": "", "ai": "", "summary": "", "first": "",
             "cwd": "", "cwd_ok": False, "updated": None, "turns": 0}
    folder = os.path.basename(os.path.dirname(path))
    with open(path, "rb") as f:
        f.seek(s["offset"])
        for line in f:
            if not line.endswith(b"\n"):
                break  # still being written
            s["offset"] += len(line)
            rec = parse(line)
            if not rec:
                continue
            kind = rec.get("type")
            if kind == "custom-title":
                s["custom"] = rec.get("customTitle") or ""
            elif kind == "ai-title":
                s["ai"] = rec.get("aiTitle") or ""
            elif kind == "summary":
                s["summary"] = rec.get("summary") or ""
            cwd = rec.get("cwd")
            # claude --resume looks a session up by the folder it was started in, which
            # names the project folder; a later cd in the session doesn't change it.
            if cwd and not s["cwd_ok"]:
                ok = re.sub(r"[^A-Za-z0-9]", "-", cwd) == folder
                if ok or not s["cwd"]:
                    s["cwd"], s["cwd_ok"] = cwd, ok
            if kind in ("user", "assistant") and not rec.get("isSidechain"):
                s["updated"] = when(rec) or s["updated"]
                if kind == "user":
                    text = user_text(rec)
                    if text:
                        # A slash command counts only when nothing else was ever said.
                        if not text.startswith("/") or " " in text:
                            s["turns"] += 1
                            s["first"] = s["first"] or " ".join(text.split())[:200]
    s["size"] = st.st_size
    return s


def live():
    """Session id -> {pid, terminal}: the Claude processes running now."""
    found = {}
    for path in glob.glob(os.path.join(glob.escape(CONFIG), "sessions", "*.json")):
        try:
            with open(path) as f:
                rec = json.load(f)
            found[int(rec["pid"])] = rec["sessionId"]
        except (OSError, ValueError, KeyError, TypeError):
            pass
    if not found:
        return {}
    # The environment says which Herdr terminal each one is in.
    out = subprocess.run(["ps", "eww", "-o", "pid=,command=", "-p", ",".join(map(str, found))],
                         capture_output=True, text=True, errors="replace").stdout
    result = {}
    for line in out.splitlines():
        m = re.match(r"\s*(\d+)\s+(.*)", line)
        if not m or "claude" not in m.group(2):
            continue  # the process number now belongs to something else
        term = re.search(r"(?:^|\s)HC_TERMINAL_ID=(\S+)", m.group(2))
        result[found[int(m.group(1))]] = {"pid": int(m.group(1)), "terminal": term.group(1) if term else None}
    return result


def cmd_list(cache_path):
    try:
        with open(cache_path) as f:
            cache = json.load(f)
        cache = cache["files"] if cache["version"] == CACHE_VERSION else {}
    except (OSError, ValueError, KeyError, TypeError):
        cache = {}
    running, kept, out = live(), {}, []
    before = json.dumps(cache, sort_keys=True)
    for path in files():
        try:
            s = kept[path] = scan(path, cache.get(path))
        except OSError:
            continue
        if not s["turns"]:
            continue  # opened and closed without a message
        sid = os.path.basename(path)[:-6]
        out.append({"id": sid, "title": s["custom"] or s["ai"] or s["summary"] or s["first"],
                    "first": s["first"], "cwd": s["cwd"], "exists": os.path.isdir(s["cwd"]),
                    "updated": s["updated"] or 0, "turns": s["turns"], "live": running.get(sid)})
    if json.dumps(kept, sort_keys=True) != before:
        os.makedirs(os.path.dirname(cache_path), exist_ok=True)
        tmp = "%s.%d" % (cache_path, os.getpid())
        with open(tmp, "w") as f:
            json.dump({"version": CACHE_VERSION, "files": kept}, f)
        os.replace(tmp, cache_path)
    out.sort(key=lambda s: -s["updated"])
    return out


def cmd_search(query):
    words = query.lower().split()
    if not words:
        return {}
    # Quotes and backslashes are escaped in the file, so only plain words can skip a line early.
    quick = [w for w in words if re.fullmatch(r"\w+", w)]
    hits = {}
    for path in files():
        try:
            f = open(path, encoding="utf-8", errors="replace")
        except OSError:
            continue
        with f:
            for line in f:
                low = line.lower()
                if not all(w in low for w in quick):
                    continue
                rec = parse(line)
                if not rec or rec.get("isSidechain"):
                    continue
                if rec.get("type") == "user":
                    shell = shell_part(rec) or {}
                    text = user_text(rec) or "%s %s" % (shell.get("stdout", ""), shell.get("stderr", ""))
                elif rec.get("type") == "assistant":
                    text = raw_text((rec.get("message") or {}).get("content"))
                else:
                    continue
                text = " ".join(text.split())
                low = text.lower()
                if all(w in low for w in words):
                    at = max(0, low.index(words[0]) - 24)
                    hits[os.path.basename(path)[:-6]] = ("…" if at else "") + text[at:at + 120]
                    break
    return hits


def tool_line(block):
    args = block.get("input") or {}
    for key in ("description", "file_path", "pattern", "query", "url", "command", "skill", "prompt"):
        if isinstance(args.get(key), str) and args[key].strip():
            return {"name": block.get("name", ""), "about": " ".join(args[key].split())[:160]}
    return {"name": block.get("name", ""), "about": ""}


def cmd_history(sid, limit):
    turns = []
    with open(find(sid), encoding="utf-8", errors="replace") as f:
        for line in f:
            rec = parse(line)
            if not rec or rec.get("isSidechain") or rec.get("type") not in ("user", "assistant"):
                continue
            shell = shell_part(rec)
            if shell:
                # The output belongs under its command.
                after = turns and turns[-1]["role"] == "user" and "shell" in turns[-1]["parts"][-1]
                if "stdout" in shell and after:
                    turns[-1]["parts"].append(shell)
                else:
                    turns.append({"n": len(turns), "role": "user", "at": when(rec), "parts": [shell]})
                continue
            if rec["type"] == "user":
                text, tools = user_text(rec), []
            else:
                content = (rec.get("message") or {}).get("content")
                text = raw_text(content).strip()
                tools = [tool_line(b) for b in content if isinstance(b, dict) and b.get("type") == "tool_use"] \
                    if isinstance(content, list) else []
            if not text and not tools:
                continue
            if len(text) > MAX_TEXT:
                text = text[:MAX_TEXT] + "\n\n… (shortened)"
            if rec["type"] == "assistant" and turns and turns[-1]["role"] == "assistant":
                parts = turns[-1]["parts"]
            else:
                parts = []
                turns.append({"n": len(turns), "role": rec["type"], "at": when(rec), "parts": parts})
            if text:
                parts.append({"text": text})
            if tools:
                if parts and "tools" in parts[-1]:
                    parts[-1]["tools"] += tools
                else:
                    parts.append({"tools": tools})
    return {"total": len(turns), "turns": turns[-limit:]}


def cmd_rename(sid, name):
    """Writes what Claude Code's own /rename does, so `claude --resume` shows the name too."""
    name = " ".join(name.split())
    if not name:
        raise SystemExit("name is empty")
    path = find(sid)
    st = os.stat(path)
    lines = "".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n" for r in (
        {"type": "custom-title", "customTitle": name, "sessionId": sid},
        {"type": "agent-name", "agentName": name, "sessionId": sid}))
    with open(path, "rb") as f:
        if st.st_size:
            f.seek(-1, os.SEEK_END)
            if f.read(1) != b"\n":
                lines = "\n" + lines
    fd = os.open(path, os.O_WRONLY | os.O_APPEND)
    try:
        os.write(fd, lines.encode())
    finally:
        os.close(fd)
    if sid not in live():
        os.utime(path, ns=(st.st_atime_ns, st.st_mtime_ns))  # renaming isn't activity
    return {"title": name}


def main(argv):
    cmd, args = argv[0], argv[1:]
    if cmd == "list":
        return cmd_list(args[0])
    if cmd == "search":
        return cmd_search(args[0])
    if cmd == "history":
        return cmd_history(args[0], int(args[1]))
    if cmd == "rename":
        return cmd_rename(args[0], args[1])
    raise SystemExit("unknown command")


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1:]), ensure_ascii=False))
