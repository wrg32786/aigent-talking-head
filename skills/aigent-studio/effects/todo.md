---
name: todo
kind: effect
moments: list
---
# Todo

A checklist card beside your head that ticks off as you talk.

**Use it when:** The speaker goes through tasks that get done one by one. Each line is ticked and crossed out as it is said.
**Where:** A card behind the speaker, high on the emptier side of the head. Set captions to off if they show the same words.
**Goes with:** lineup before it, to promise the list. Each tick set to its own word.
**Avoid:** More than 3 short items, or slow-push under it: the hair covers the last line. A title at the same time. checklist or apple-toggles in the same reel.
**Example:** On "record it, drop it in, hit send", the lines are ticked on "record", "drop" and "send".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "todo", fields: { text: "..." } }] } }`.
It needs text: items joined with |. Use words the person says.
3 to 6 s, calm energy. Captions: Sits beside and above the head.
