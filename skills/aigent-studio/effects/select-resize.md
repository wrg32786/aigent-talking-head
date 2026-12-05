---
name: select-resize
kind: effect
moments: number, proof
---
# Select resize

A blue selection box grabs your number above your head and a cursor drags it bigger.

**Use it when:** The line has a short number that grew: 2x, 40%, ten times. A cursor grabs it and drags it bigger.
**Where:** Above the head, its lower edge behind the hair. Set captions to off if they show the same number.
**Goes with:** lean-in on the next line, once the number has stopped growing. No title at the same time.
**Avoid:** Numbers that fell. Over 9 characters, which run off the sides. Another word or panel above the head. Once a reel.
**Example:** On "we are up 40 percent", a blue box grabs 40% on "40" and drags it bigger.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "select-resize", fields: { text: "..." } }] } }`.
It needs text: the number, default 2X. Use words the person says.
2 to 3.5 s, medium energy. Captions: Above the head.
