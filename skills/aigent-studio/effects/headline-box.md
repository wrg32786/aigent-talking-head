---
name: headline-box
kind: effect
moments: hook, claim
---
# Headline box

A punch-in with a two-line headline above your head, the second line in a white box.

**Use it when:** The first line is the title of the video ("how I got X to do Y"). The second half stands out in a white box.
**Where:** Above the head, over the hair in a close shot. Set captions to off if they repeat the headline.
**Goes with:** backdrop-word later, for its key word. No title at the same time. End it on a cut, because the zoom snaps back.
**Avoid:** A head high in the frame. lean-in, slow-push or another camera move at the same time. phone-fan in the same reel, which has the same headline.
**Example:** On "how I edit a reel in five minutes", the first line lands on "how" and the second wipes in below it in its box.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "headline-box", fields: { text: "..." } }] } }`.
It needs text: two lines joined with |. Use words the person says.
2 to 4 s, medium energy. Captions: Headline sits above the head; captions stay put.
