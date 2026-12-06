---
name: led-sign
kind: effect
moments: reveal, name, cta
---
# Led sign

The lights drop and a glowing LED sign types itself out behind you.

**Use it when:** The line says something opens or goes live: a launch, a shop, a date. The lights drop and a glowing sign types the word.
**Where:** Above and behind the head, in a dark room. Set captions to off if they show the same word.
**Goes with:** A quiet line before it and a plain shot after. No title at the same time.
**Avoid:** A dark take. Lines over 10 letters, which come out small. spotlight or a colour look at the same time. Once a reel.
**Example:** On "we are finally live", the lights drop on "live" and LIVE types itself in glowing dots.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "led-sign", fields: { text: "..." } }] } }`.
It needs text: lines joined with |. Use words the person says.
2.5 to 4 s, medium energy. Captions: Behind the head; darkens the room.
