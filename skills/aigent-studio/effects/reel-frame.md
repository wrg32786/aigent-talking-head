---
name: reel-frame
kind: effect
moments: story
---
# Reel frame

Your video shrinks into an Instagram reel card.

**Use it when:** The line is about one of their posts ("the reel I put up on Monday"). The shot turns into that post.
**Where:** The whole picture shrinks into a card, with a blurred copy round it and the handle at the lower left. Captions and titles hide.
**Goes with:** A plain full frame before and after. place-in-grid on the next line, for the rest of the page.
**Avoid:** Lines about results: the card always shows 26.9K likes and 412 comments, which are made up. Camera moves at the same time.
**Example:** On "this is the reel I posted on Monday", the shot shrinks into a card on "reel".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "reel-frame", fields: { text: "..." } }] } }`.
It needs text: handle shown on the card. Use words the person says.
2 to 3.5 s, medium energy. Captions: Captions would float over the card edge; hide them for this window.
