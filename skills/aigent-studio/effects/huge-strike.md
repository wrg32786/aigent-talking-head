---
name: huge-strike
kind: effect
moments: objection, number
---
# Huge strike

One huge serif word wipes in behind your head, then a red line crosses it out.

**Use it when:** The line names the old way, the old price or a myth, right before the better one. The word goes up huge and is crossed out.
**Where:** Behind the head, near the top. Set captions to off if they show the same word.
**Goes with:** select-resize or backdrop-word on the next line, for the new number or word. No title at the same time.
**Avoid:** A word people should still trust. Words over 10 letters, which come out small. crayon-write or backdrop-word at the same time. More than twice a reel.
**Example:** On "it used to take eight hours", 8 HOURS goes up on "eight" and is crossed out as the line ends.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "huge-strike", fields: { text: "..." } }] } }`.
It needs text: the word. Use words the person says.
1.5 to 3 s, high energy. Captions: Behind the head.
