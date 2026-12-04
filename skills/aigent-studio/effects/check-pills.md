---
name: check-pills
kind: effect
moments: list
---
# Check pills

Grid-paper room, reel boards pinned behind you and blue pills that a cursor clicks.

**Use it when:** The line runs through what is included ("hooks, captions, cuts"). Each point is clicked on as a blue pill.
**Where:** Two boards of reel covers behind the head, the pills on the chest in the caption band. Set captions to off.
**Goes with:** checklist instead, when each point needs its own sentence.
**Avoid:** Close shots, where the pills pile up at the bottom. A slow list, or more than 5 points: all pills are in after a second. A rough cut-out. pastel-word in the same reel.
**Example:** On "hooks, captions, cuts, all done", three blue pills click on, starting at "hooks".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "check-pills", fields: { text: "...", handle: "..." } }] } }`.
It needs text: pills joined with |; handle: board handle (injected). Use words the person says.
3 to 5 s, medium energy. Captions: Pills land between 30% and 90% height; check frames.
