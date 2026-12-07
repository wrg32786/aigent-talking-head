#!/bin/bash
# one vision read per reel with gpt-6.2-astra (Codex CLI, read-only, no tools needed). Resumable; usage kept in logs/eye-<sc>.jsonl
cd "$(dirname "$0")"; mkdir -p logs out
for d in "$@"; do a=${d%/*}; s=${d#*/}; o=out/$a/$s
  [ -s $o/eye.raw.json ] && python3 -c "import json;json.load(open('$o/eye.raw.json'))" 2>/dev/null && continue
  [ -f $o/measure.json ] || { echo "$(date +%T) skip $d no measure" >> logs/eye.log; continue; }
  python3 make_prompt.py $a $s >/dev/null
  timeout 900 codex exec -m gpt-6.2-astra -s read-only --skip-git-repo-check --ephemeral -C $o --json -i $o/hook.jpg -i $o/key.jpg -i $o/end.jpg -o $o/eye.raw.json - < $o/prompt.txt > logs/eye-$s.jsonl 2>&1
  python3 -c "import json;json.load(open('$o/eye.raw.json'))" 2>/dev/null && echo "$(date +%T) ok $d" >> logs/eye.log || echo "$(date +%T) BAD $d" >> logs/eye.log
done
