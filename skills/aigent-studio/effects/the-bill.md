---
name: the-bill
kind: effect
moments: list, number
---
# The bill

Prints your instructions like a receipt into the wall above your head.

**Use it when:** The line adds up costs, hours or steps to a total. A receipt prints them, so people see what it comes to.
**Where:** Above the head from the very top, its first line above the safe area. Set captions to off if they show the same words.
**Goes with:** lean-in on the next line, after the total has printed. No title at the same time.
**Avoid:** More than 4 short lines, or a head high in the frame: the receipt shrinks until nobody can read it. lineup, todo or countdown-flip at the same time.
**Example:** On "hosting, the app, the editor, 94 dollars a month", the receipt starts printing on "hosting" and ends with the total.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "the-bill", fields: { text: "..." } }] } }`.
It needs text: lines joined with |. Use words the person says.
2.5 to 4.5 s, medium energy. Captions: Top of frame.
