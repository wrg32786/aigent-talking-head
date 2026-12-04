---
name: apple-toggles
kind: effect
moments: list, cta
---
# Apple toggles

An iPhone settings card flips its switches on, one line at a time. Default sits above you tucked behind your head with a gentle zoom; pos=below puts it under the chin.

**Use it when:** The line is about things people turn on: settings, features, habits. A phone switch flips for each one.
**Where:** A card above the head, its lower edge behind the hair. Set captions to off if they show the same words.
**Goes with:** A plain shot after it. Each flip set to its own word. No title at the same time.
**Avoid:** More than 3 rows: the last one hides behind the hair. todo or checklist in the same reel. slow-push or another camera move at the same time.
**Example:** On "captions on, music on, done", the first switch flips on "captions" and the second on "music".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "apple-toggles", fields: { text: "..." } }] } }`.
It needs text: rows joined with |. Use words the person says.
3 to 5 s, calm energy. Captions: Default above-head card is safe. With pos=below, hide captions.
