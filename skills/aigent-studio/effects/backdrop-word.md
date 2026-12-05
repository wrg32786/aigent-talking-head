---
name: backdrop-word
kind: effect
moments: hook, claim, name, reveal
---
# Backdrop word

A giant word in tall type rises in behind you, letter by letter, with your head cutting into it.

**Use it when:** The line is about one word, or names a product for the first time. That word stands behind the speaker like a sign.
**Where:** Behind the head, then it rises clear of the hair after a second. Set captions to off if they show the same word.
**Goes with:** lean-in on the next line, once the word has been read. No title at the same time.
**Avoid:** Words over 9 letters, which come out thin. Under 5 letters the tops touch the edge of the frame. huge-strike, crayon-write or led-sign next to it. More than twice a reel.
**Example:** On "the tool is called Claude", CLAUDE rises letter by letter behind the head on "Claude".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "backdrop-word", fields: { text: "..." } }] } }`.
It needs text: the word. Use words the person says.
1.5 to 3 s, medium energy. Captions: Behind the head, above the caption band.
