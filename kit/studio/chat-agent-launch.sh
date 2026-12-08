#!/usr/bin/env bash
# Starts the chat agent for Studio (its chat page, at / and /chat) with Claude Code, locked down to the Studio MCP tools
# plus Read: no shell, no file writes, no web, and no raw kit draft/render (it uses studio_run, so the
# transcript sign-off and the storyboard stop apply). It never publishes: the Buffer tools are blocked.
#
# Start Studio first (the sign-off gates are on with --signoff, as npm run studio starts it):
#   STUDIO_DIR=/path/to/session node kit/studio/server.mjs --port 4757 --signoff   (npm run studio does the same)
# Then, from anywhere:
#   STUDIO_PORT=4757 STUDIO_DIR=/path/to/session kit/studio/chat-agent-launch.sh
# Optional: CLAUDE_MODEL (passed to --model), PYTHON (the Python the kit uses), CLAUDE (the claude binary).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PORT="${STUDIO_PORT:-4757}"
SDIR="${STUDIO_DIR:-$ROOT/jobs/.studio}"
NODE_BIN="$(command -v node)"
CFG="$(mktemp -t studio-chat-mcp.XXXXXX.json)"
trap 'rm -f "$CFG"' EXIT
node -e 'const [cfg, node, mcp, py, dir, port] = process.argv.slice(1); const env = { STUDIO_DIR: dir, STUDIO_PORT: port }; if (py) env.PYTHON = py;
require("fs").writeFileSync(cfg, JSON.stringify({ mcpServers: { "aigent-talking-head": { type: "stdio", command: node, args: [mcp], env } } }));' \
  "$CFG" "$NODE_BIN" "$ROOT/kit/mcp.mjs" "${PYTHON:-}" "$SDIR" "$PORT"
PROMPT="$(sed "s/{{PORT}}/$PORT/g" "$ROOT/skills/aigent-studio/chat-agent-prompt.md")"
PROMPT="$PROMPT
Required editing rules: $(node -e 'process.stdout.write(JSON.stringify(require(process.argv[1]).load()))' "$ROOT/kit/book-gates/index.cjs")"
cd "$ROOT" && unset PYTHONPATH
MODEL_ARGS=(); [ -n "${CLAUDE_MODEL:-}" ] && MODEL_ARGS=(--model "$CLAUDE_MODEL")
"${CLAUDE:-claude}" -p "$PROMPT" ${MODEL_ARGS[@]+"${MODEL_ARGS[@]}"} --strict-mcp-config --mcp-config "$CFG" \
  --allowedTools "mcp__aigent-talking-head" "Read" \
  --disallowedTools "Bash" "Write" "Edit" "MultiEdit" "NotebookEdit" "WebFetch" "WebSearch" "Task" "Glob" "Grep" \
  "mcp__aigent-talking-head__buffer_post_reel" "mcp__aigent-talking-head__buffer_channels" "mcp__aigent-talking-head__studio_start" \
  "mcp__aigent-talking-head__studio_settings" "mcp__aigent-talking-head__draft" "mcp__aigent-talking-head__render" \
  --output-format stream-json --verbose
