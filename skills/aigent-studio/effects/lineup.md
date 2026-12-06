---
name: lineup
kind: effect
moments: hook, list
---
# Lineup

Numbered tiles fan out in an arc above your head.

**Use it when:** The line promises six or more things ("seven tools I use"). Numbered tiles show how many are coming.
**Where:** An arc behind the speaker, from ear to ear over the head. Captions stay, well below it.
**Goes with:** todo or checklist afterwards, to take the items one by one. No title at the same time.
**Avoid:** Fewer than six items, which drop beside the ears. Names over one word: the text is tiny. Close shots, where the head hides the middle tiles. the-bill at the same time.
**Example:** On "these are the seven tools I use", seven numbered tiles fan out behind the head on "seven".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "lineup", fields: { text: "..." } }] } }`.
It needs text: tile names joined with |. Use words the person says.
2.5 to 4 s, medium energy. Captions: Sits above the head.
