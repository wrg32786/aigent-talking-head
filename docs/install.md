# Install Talking Head Studio (for agents)

The person gave you a GitHub link or a downloaded zip and asked you to install this and open it when it is ready. You are a terminal agent that can run commands (Claude Code first, then Codex, Cursor, Gemini CLI, OpenCode or another MCP client). Do every step you can yourself, in order. At each step, say the short "Say to the person" line in plain words. Tell them only what you cannot do, one line each, with the exact command if they need to type a password. Do not render, post or upload anything. Do not ask them to paste a key in chat. None are required to install, connect or open Studio. After the page is open, walk them through a free Pexels key (step 10).

Studio is a local web page at http://127.0.0.1:4757. It turns talking-head footage into finished reels. The page is a chat: they talk, record or drop files there, and you, connected over MCP, answer it and do the editing.

The one-line prompt this doc belongs to (also in the README):

```
Read https://github.com/wrg32786/aigent-talking-head/blob/main/docs/install.md and follow it to install, set up and connect Talking Head Studio in this agent, then open Studio.
```

If they only handed you the repo URL or a zip and said "run and install this, and when it is ready open it for me," follow this same doc.

## 1. Find out where you are

**Say to the person:** I'm checking your computer and whether Studio is already on it.

- The OS: run `uname -s` (macOS says `Darwin`, Linux says `Linux`). On Windows use PowerShell; `$env:OS` says `Windows_NT`.
- Your own name: Claude Code, Codex CLI, Cursor (editor or `cursor-agent`), Gemini CLI, OpenCode, Windsurf, Claude Desktop or another MCP client. You need it in step 5.
- An existing checkout: if the current folder, `~/aigent-talking-head` or `%USERPROFILE%\aigent-talking-head` has `kit/mcp.mjs` and a `package.json` whose name is `aigent-talking-head`, reuse it. Do not clone a second copy. If they pointed you at an unzipped folder, reuse that too once it matches those files.

## 2. Check what's already on the machine

**Say to the person:** I'm checking Git, Node, ffmpeg, Python and Chrome, and I'll install anything that's missing.

Report the versions. Install what is missing with the commands below. If a command needs their password or admin rights, ask first, or pass them the exact line and wait.

On a Mac without `brew`, the macOS column can't work yet. Give them the install line from https://brew.sh (it needs their password) and the "Next steps" lines it prints at the end, wait, then continue. If your shell still can't find `brew`, it is at `/opt/homebrew/bin/brew`.

| Need | How to check | If it's missing (macOS) | If it's missing (Windows PowerShell) | If it's missing (Linux) |
|---|---|---|---|---|
| Git | `git --version` | `brew install git` | `winget install --id Git.Git -e --accept-source-agreements --accept-package-agreements` | `sudo apt-get install -y git` (or `sudo dnf install -y git`, `sudo pacman -S --noconfirm git`) |
| Node.js 18 or newer, and npm | `node -v`, `npm -v` | `brew install node` | `winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements` | the distro `nodejs` (and `npm` if it is separate) if it is 18+ (Debian 12, Ubuntu 24.04); on older distros (Ubuntu 22.04 ships 12) use nvm or NodeSource from https://nodejs.org/en/download |
| ffmpeg and ffprobe, with the `drawtext` filter | `ffmpeg -version`, `ffprobe -version`, and `ffmpeg -hide_banner -filters` must list `drawtext` | `brew install ffmpeg-full` (the plain `ffmpeg` formula has no `drawtext`), then `npm run setup:all`: ffmpeg-full is keg-only, so setup records it in Studio's own `local/tools.json` and every kit command and Studio use it from there; nobody's `PATH` changes. If an older Homebrew `ffmpeg` then fails to start, `brew upgrade ffmpeg`. | `winget install --id Gyan.FFmpeg -e --accept-source-agreements --accept-package-agreements` | `sudo apt-get install -y ffmpeg` (or `sudo dnf install -y ffmpeg`, `sudo pacman -S --noconfirm ffmpeg`) |
| Python 3.10 or newer | `python3 --version` (Windows: `py -3 --version`) | `brew install python@3.12` or https://www.python.org/downloads/ | `winget install --id Python.Python.3.12 -e --accept-source-agreements --accept-package-agreements`, then open a new PowerShell so `py` is on PATH. The python.org installer must have "Add to PATH" ticked. | usually installed; on Debian/Ubuntu also `sudo apt-get install -y python3 python3-venv` if `python3 -m venv` fails |
| Chrome or Chromium | `npm run chrome` once you are in the kit folder, or look for a normal Chrome install | https://www.google.com/chrome/ | https://www.google.com/chrome/ | `google-chrome` or `chromium` package, or https://www.google.com/chrome/ |

Once the kit is on disk (step 3), `npm run setup:all -- --check` names these cases, including a Mac ffmpeg that is missing `drawtext`. Run it again after step 4. If Chrome is installed in an unusual place, set `CHROME_PATH` to the binary. Studio's page works in any browser; rendering titles and graphics needs Chrome or Chromium.

The one-line installer in step 3 can install the same missing tools (`--yes` on macOS and Linux, `AIGENT_YES=1` on Windows). Ask the person first, because those need admin rights. On Windows, tell them too that this, and every `winget` line above, accepts winget's terms and the license of each program for them.

## 3. Get the kit

**Say to the person:** I'm getting the Studio code onto your computer.

**Already on disk.** In that folder: `git pull --ff-only` (if it fails because of local changes, leave them alone and say so), then `npm install`. If the folder is from a zip and has no `.git`, skip the pull and go to step 4.

**They gave you the GitHub link, and there is no checkout.** Run the installer. It checks the tools above, clones to `~/aigent-talking-head` (Windows: `%USERPROFILE%\aigent-talking-head`), runs `npm install`, makes the Python venv and adds a desktop launcher named "Talking Head Studio". It is safe to run again.

- macOS or Linux: `curl -fsSL https://raw.githubusercontent.com/wrg32786/aigent-talking-head/main/install/install.sh | bash -s -- --yes --no-open`
- Windows (PowerShell): `$env:AIGENT_YES='1'; irm https://raw.githubusercontent.com/wrg32786/aigent-talking-head/main/install/install.ps1 | iex`

`--yes` (macOS and Linux) or `AIGENT_YES=1` (Windows) lets it install missing system tools with Homebrew, winget, apt, dnf or pacman. Ask first if they have not already said yes to installing things. On Windows this also accepts winget's terms and each program's license (ffmpeg, Python, Git, Node.js, Chrome) for them, so say that when you ask. If a tool needs their password, the installer stops and names it: give them the step 2 line for it, wait, then run the installer again. Other options (when you run the script as a file): `--dir <path>` or `-Dir <path>` (default `~/aigent-talking-head`), `--no-shortcut` / `-NoShortcut`, `--minimal` / `-Minimal` (skip the Whisper model and the effects pass). The Windows script piped through `iex` reads those from `AIGENT_DIR`, `AIGENT_REPO`, `AIGENT_BRANCH` and `AIGENT_YES`. The macOS and Linux installer also has `--no-open`, so you can connect in step 5 and then start Studio yourself. The Windows installer has no `--no-open` flag. With `AIGENT_YES=1` it does not ask; it starts Studio in its own window at the end. That is fine: step 7 reuses it.

If you cannot run the installer, clone by hand:

```
git clone https://github.com/wrg32786/aigent-talking-head ~/aigent-talking-head
cd ~/aigent-talking-head
npm install
```

Windows PowerShell, if you want it in the user profile folder:

```
git clone https://github.com/wrg32786/aigent-talking-head $HOME\aigent-talking-head
cd $HOME\aigent-talking-head
npm install
```

**They gave you a downloaded zip.** There is no separate zip installer yet. Use the GitHub source zip (the repo's Code button, "Download ZIP", or a GitHub release's source zip). Unzip it into their home folder and rename the folder it makes (a GitHub zip of the main branch unpacks to `aigent-talking-head-main/`) to `aigent-talking-head`, so step 1 finds it again after the restart in step 6. Then run `npm install` in that folder and continue at step 4.

macOS or Linux:

```
unzip ~/Downloads/aigent-talking-head-main.zip -d "$HOME"
mv ~/aigent-talking-head-main ~/aigent-talking-head
cd ~/aigent-talking-head
npm install
```

Windows PowerShell:

```
Expand-Archive -LiteralPath $HOME\Downloads\aigent-talking-head-main.zip -DestinationPath $HOME
Rename-Item $HOME\aigent-talking-head-main aigent-talking-head
cd $HOME\aigent-talking-head
npm install
```

If the zip name or the folder name is different (for example a release tag like `aigent-talking-head-1.32.1`), use the real names, and still rename the folder to `aigent-talking-head`. Confirm `package.json` is in the folder you `cd` into. Do not clone a second copy on top of it.

## 4. Install everything up front

**Say to the person:** I'm installing Studio now. This can take a few minutes, and it may download a speech model of about 470 MB.

**On Windows, add:** If ffmpeg or Chrome is missing, I install it with winget. That accepts winget's terms and the program's license for you. Is that all right?

In the kit folder:

macOS and Linux:

```
export PYTHON="$PWD/.venv/bin/python"
npm run setup:all -- --yes
```

Windows (PowerShell):

```
$env:PYTHON = "$PWD\.venv\Scripts\python.exe"
npm run setup:all -- --yes
```

If the venv does not exist yet, `setup:all` creates it. Agent shells often start fresh for each command, so set `PYTHON` again on any later command that needs it, like `check` and `smoke` in step 8. `studio_start`, `npm run studio:agent` and the desktop launcher find the venv by themselves.

`setup:all` installs what is missing and skips what is there: Node packages, the Python venv and requirements, yt-dlp and instaloader (reference links), ffmpeg and ffprobe, Chrome, the Whisper model (small.en, about 470 MB), the effects pass and the person mask weights, the humanizer skill and the Studio page. It is safe to run again or stop halfway. It ends with a summary, a list of anything only the user can do (`forUser`), and a line to restart Studio if it is already running.

The one-line installer already runs this. If you used it, still run `npm run setup:all -- --check` in step 8.

## 5. Connect yourself over MCP

**Say to the person:** I'm connecting myself to Studio so I can answer you in the page.

Run the line for the agent you are, in the kit folder. Each one only adds what is missing. These match the **Connect agent** dialog in Studio, which shows the same steps with this install's real paths.

| You are | Run | What it does |
|---|---|---|
| Claude Code | `npm run studio:connect -- claude --user` | `claude mcp add` for `aigent-talking-head` (with `PYTHON` set to the kit's venv) and the Studio hook in `~/.claude/settings.json` |
| Codex CLI | `npm run studio:connect -- codex` | adds `[mcp_servers.aigent-talking-head]` to `~/.codex/config.toml` with `tool_timeout_sec = 3600` |
| Cursor | `npm run studio:connect -- cursor --user` | adds the server to `~/.cursor/mcp.json` (the editor and `cursor-agent` read the same file) |
| Gemini CLI | `gemini mcp add --scope user -e PYTHON=<kit python> aigent-talking-head node <kit>/kit/mcp.mjs` | the user scope, so it works in every folder |
| OpenCode | `opencode mcp add aigent-talking-head --global --env PYTHON=<kit python> -- node <kit>/kit/mcp.mjs` | a global local server |
| Windsurf or another MCP app | `npm run studio:connect -- print` | prints the `mcpServers` JSON to add to the app's MCP config |
| Claude Desktop | see the Claude Desktop notes below | not a row in Studio's Connect agent sheet; you paste the printed JSON into Claude Desktop's config |

`<kit>` is the kit folder's full path. `<kit python>` is `<kit>/.venv/bin/python` (Windows: `<kit>\.venv\Scripts\python.exe`). Use `node` from the same install that ran step 4. On Windows, JSON paths use escaped backslashes (for example `"C:\\Users\\you\\aigent-talking-head\\kit\\mcp.mjs"`).

Check it: `claude mcp get aigent-talking-head`, `codex mcp list`, `agent mcp list`, `gemini mcp list` or `opencode mcp list`.

### Claude Desktop

Claude Desktop does not run this install for you the way Claude Code does. Get the kit onto disk first (steps 2 to 4), then register the MCP server, then start Studio in step 7 (`npm run studio:agent` in a terminal, or the desktop shortcut if the one-line installer made one).

**No terminal: the Code tab.** Claude Desktop's Code tab is Claude Code inside the app. Open the kit folder there and accept the folder's trust prompt and the prompt to use its MCP server: the kit's `.mcp.json` starts Studio's MCP server (`node kit/mcp.mjs`, from the kit folder, with the kit's venv), so nothing has to be registered by hand. Then ask it to start Studio (step 7). Project `.mcp.json` servers load in the Code tab as in the CLI (https://code.claude.com/docs/en/mcp, https://code.claude.com/docs/en/desktop). The steps below are for the Chat tab.

1. In the kit folder run `npm run studio:connect -- print`. It prints a `mcpServers` object with this install's `node` path, `kit/mcp.mjs` and `PYTHON` when the venv exists.
2. Open Claude Desktop's MCP config. The documented way is the Claude menu in the system menu bar (not the settings inside the chat window), Settings, Developer, Edit Config. That creates the file if it is missing. The file is:
   - macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
   - Windows: `%APPDATA%\Claude\claude_desktop_config.json`; the Microsoft Store build keeps it in `%LOCALAPPDATA%\Claude-Data\claude_<id>\claude_desktop_config.json` instead (found on a Store install, December 2026), so prefer Edit Config, which opens the right file
3. Merge the printed `mcpServers.aigent-talking-head` entry into that file. Keep any other servers that are already there. Do not replace the whole file if it already has entries.
4. Fully quit Claude Desktop and open it again. A window reload is not enough.

Those file paths and the Settings, Developer, Edit Config route come from the MCP docs for connecting a local server (https://modelcontextprotocol.io/docs/develop/connect-local-servers), which is the same source Studio already cites for "Other / generic MCP". Studio's Connect agent sheet does not yet have a Claude Desktop row, and this repo has not been used to click through Claude Desktop on a real machine. If the tools do not appear after a full restart, say so honestly and fall back to the printed JSON plus that official Settings path.

### API keys (never in chat)

You do not need any API key to install, connect or open Studio. The connected terminal agent answers the Studio chat. Never ask the person to paste a key in chat.

After the page is open, walk them through a free Pexels key in step 10, unless `setup_status` or `broll_providers` already shows one is set. Other optional keys, only if they later want them, go in Studio under **Connectors** (the button at the top of the chat page), or in the environment. They are saved on this computer in `jobs/.studio/keys.json` (gitignored, owner-only). An environment variable wins if both are set. Keys are never logged, never sent to the page and never given to you.

- After install: a free Pexels key for sharp stock B-roll (step 10). Without it, Studio can only use lower-quality public-domain clips, often 720p.
- Optional, also for stock B-roll: a Pixabay key, on the same Settings page.
- Optional, for the Studio chat without you, or for generated B-roll: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY` or `GOOGLE_API_KEY`, and the other generate providers listed in Settings.
- Optional, for sending drafts to Buffer: `BUFFER_API_KEY` plus a host key (Cloudflare R2 or Cloudinary).
- Optional, later, and not a Studio Settings row: a HeyGen account if they generate talking-head takes elsewhere, and `FREESOUND_API_KEY` if they search for new sounds.

A local model (Ollama, LM Studio or llama.cpp) can also answer the chat, with no key. They pick that in Settings.

## 6. Reload if the tools are not there yet

**Say to the person:** Please restart me once so I can see Studio's tools. Then send me the same message again and I'll pick up from here.

New MCP servers load when a session starts. If `setup_status` and `studio_start` are not in your tools yet, tell them that one line (Claude Code: `/exit`, then `claude` again, or `/mcp` to reconnect; Codex, Cursor, Gemini CLI and OpenCode: a new session; Claude Desktop: a full quit and reopen). You pick up from here; every step above is safe to repeat.

## 7. Start Studio and open the browser

**Say to the person:** I'm starting Studio and opening it in your browser.

Call the `studio_start` tool. Without the tool yet, run `npm run studio:agent` in the kit folder: it starts Studio in the background, opens the page in their browser and prints the URL as JSON (for example `{"url":"http://127.0.0.1:4757","started":true,"running":true,"pid":12345,"log":"<kit>/jobs/.studio/server.log"}`, with the full path in `log`). The page is http://127.0.0.1:4757/ (the chat; `/chat` opens the same page). Both start Studio with the transcript sign-off and storyboard stop on (`--signoff`, the same as `STUDIO_TX_SIGNOFF=1`); there is nothing to set.

Studio listens only on 127.0.0.1. The default port is 4757. To use another port: `npm run studio:agent -- --port 4758`, or set `STUDIO_PORT`. If an older Studio from this kit is already running on that port, `studio_start` / `studio:agent` reuses it and opens the browser again. If the port is in use by something else, the server prints: `Port 4757 is in use by another program. Start Studio on another port: npm run studio -- --port 4758`. Stop a Studio that this command started with `npm run studio:agent -- --stop`, or close the Studio window the launcher or installer opened.

If the browser does not open (for example a computer with no display, or `CI` is set), tell them the URL and let them open it. On macOS the opener is `open`, on Windows it is `cmd /c start`, on Linux it is `xdg-open`.

If the one-line installer ran, they can also double-click "Talking Head Studio" on the desktop (or run `studio.sh` / `studio.bat` in the kit folder). That starts the page even with no agent connected.

## 8. Health check

**Say to the person:** I'm checking that everything is ready.

Call `setup_status` (or run `npm run setup:all -- --check`). Every core item should be ready (Node packages, the Python venv, ffmpeg with `drawtext`, Chrome, the Studio page). For each one that is not, fix it yourself if you can (run its fix line) and check again. What is left goes in the `forUser` list. Feature items (Whisper already cached, yt-dlp, instaloader, the effects pass, the person mask, rea-video) can be installed now with `npm run setup:all -- --yes` if they were skipped.

Optional, a few minutes: `PYTHON="$PWD/.venv/bin/python" npm run check` must print `CHECK PASS`. A fuller check, several minutes, with no keys or network: `PYTHON="$PWD/.venv/bin/python" npm run smoke` must print `SMOKE PASS`. On Windows, start each one with `$env:PYTHON="$PWD\.venv\Scripts\python.exe";` instead. Do not tell them it is fully installed while a core item is still failing.

You can also confirm the page itself: `curl -sI http://127.0.0.1:4757/` should be HTTP 200, and `curl -sf http://127.0.0.1:4757/api/state` should return JSON. In Windows PowerShell type `curl.exe`, because `curl` there is a different command.

## 9. Tell the person and listen

**Say to the person:** Studio is installed, connected to me and open at http://127.0.0.1:4757. Drop a take into the chat, press Record to film with the teleprompter, or paste a reel you like.

Two or three short lines:

- Studio is installed, connected to you and open at the URL from step 7.
- Anything only they can do, one line each, from `forUser` and the steps above. For example: "Installing ffmpeg needs your password: run sudo apt-get install -y ffmpeg", "Restart me once so I can see Studio", "Allow camera access when the browser asks" (only when they record in Studio). If `forUser` includes the Pexels walkthrough, do step 10 next.
- How to start: drop a take into the chat, press **Record** in the chat to film with the teleprompter, or paste a reel they like.

Then do step 10 if no stock key is set. After that, run the Studio chat loop from `skills/aigent-studio/SKILL.md`: `studio_wait_for_message`, act, `studio_reply`, repeat. The page shows that you are connected and listening.

Never say it is installed while a core step is failing. Never ask them to do something you can do yourself.

## 10. Add a free Pexels key for stock footage

**Say to the person:** Studio can find sharp stock clips if you add a free Pexels key. Without it, it can only use lower-quality public-domain videos, often 720p.

Call `setup_status` or `broll_providers`. If Pexels or Pixabay already shows as set, skip this step. Never read `jobs/.studio/keys.json`, and never print or ask for the key value.

If no stock key is set:

1. Tell them why, in the line above.
2. Ask them to open https://www.pexels.com/api/ in their browser, sign in or create a free account, and get a key.
3. Ask them to paste it in Studio: press **Connectors** at the top of the chat page, find the Pexels entry, paste the key, then press **Connect** and **Test**. Never ask them to paste the key in chat or in the terminal.
4. When they say they are done, call `broll_providers` again. If Pexels is set (and its Test passed if the tool shows that), say the key is saved and Studio can search Pexels now. If it is still not set, walk them through Connectors again.
5. Mention Pixabay only as an optional extra, in the same Connectors list.

If a B-roll search later runs with no stock key, `get_broll_research` and `search_free_library` include a `warning`. Tell them that warning in plain words and offer this same step. Do not quietly settle for public-domain 720p clips.

## 11. How to update later

**Say to the person:** I'll update the Studio install you already have. (On Windows, add the winget line from step 4.)

In the kit folder, if it is a git clone:

```
git pull --ff-only
npm install
npm run setup:all -- --yes
```

If `git pull --ff-only` fails because of local changes, leave them alone and say so. Then run `npm run setup:all -- --check` and start Studio again (stop the old process first if it is still running: `npm run studio:agent -- --stop`, or close the Studio window the launcher or installer opened).

The one-line installer is safe to run again. It updates an existing clone and skips work that is already done.

A zip install has no git history, so `git pull` will not work there. Either download a fresh zip and install it in a new folder, or (better, if they want easy updates) clone the repo with git and run the steps above. Do not overwrite their `jobs/` folder or `jobs/.studio/keys.json`.

## Common errors

| What you see | What to do |
|---|---|
| `Node.js 18 or newer` is missing, or `Node.js N is too old` | Install Node 18+ with the command in step 2 (on an older Linux, nvm or NodeSource, because the distro package is too old there), then open a new terminal so `node` and `npm` are on PATH. |
| `ffmpeg` is missing, `no drawtext filter`, or titles cannot render | On a Mac: `brew install ffmpeg-full`, then `npm run setup:all` (it records ffmpeg-full for Studio; `npm run setup:all -- --check` shows ffmpeg ready). If an older Homebrew `ffmpeg` stops starting after that, `brew upgrade ffmpeg`. On Windows use the Gyan.FFmpeg winget command in step 2. On Linux install the `ffmpeg` package. `npm run setup:all -- --check` names the exact fix. |
| `externally managed environment` or PEP 668 when using system `pip` | Do not pip-install into system Python. Use the kit venv in step 4 (`PYTHON` pointed at `.venv`). |
| `The Python venv module is missing` (Debian/Ubuntu) | `sudo apt-get install -y python3-venv`, then run `setup:all` again. |
| `Python 3.10 or newer is missing` | Install Python with the command in step 2. On Windows, tick "Add to PATH" or open a new PowerShell after winget. |
| Chrome not found | Install Chrome from https://www.google.com/chrome/, or set `CHROME_PATH` to the browser binary. `npm run chrome` prints the one it found. |
| `Port 4757 is in use by another program` | Reuse it if it is already this kit's Studio (`npm run studio:agent` will open the page). If it is something else, start on another port: `npm run studio:agent -- --port 4758`. |
| `Studio did not start on http://127.0.0.1:4757` | Read the tail of `jobs/.studio/server.log` (the path is in the error). Fix what it says, then start again. |
| `git pull` would not fast-forward, or "you have local changes" | Leave their changes alone, say so, and keep going with the folder as it is, or ask before you discard anything. |
| The install folder exists and is not a clone of the kit | Pick another folder (`--dir` / `-Dir`), or use that folder if it is an unzipped copy of this repo (step 3). |
| `claude: command not found` (or the connect script says the CLI is not on PATH) | Install Claude Code, or register by hand with the `claude mcp add` line the connect script prints. Cursor, Codex and the others have their own rows in step 5. |
| `setup_status` and `studio_start` are not in your tools | Restart the agent once (step 6). For Claude Desktop, fully quit and reopen. |
| `npm run check` does not print `CHECK PASS` | Read the log (the installer writes `/tmp/aigent-check.log`, or `%TEMP%\aigent-check.log` on Windows). Fix the reported error and run it again. Do not tell the person the install passed. |
| Claude Desktop does not show the Studio tools | Confirm the JSON was merged (not overwritten past other servers), paths are absolute, `PYTHON` points at the venv, and Claude Desktop was fully quit and reopened. If it still fails, say so and use Claude Code or another terminal agent, which this repo has actually been tested with. |

Never say it is installed while a step is failing.

---

The one-line "read this doc and follow it" install follows the idea of [OpenMotion](https://github.com/nexu-io/openmotion)'s agent quick start (Apache-2.0). The steps and wording here are written for this kit.
