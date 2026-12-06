---
name: pastel-word
kind: effect
moments: cta, name
---
# Pastel word

A soft lavender room, a giant word behind you and a profile card that gets followed.

**Use it when:** The line asks for a follow, and people should also learn who the speaker is. A cursor presses Follow on their profile card.
**Where:** One word behind the head, the card low, below the safe area. Set captions to on, or they jump to the top and land on the word.
**Goes with:** The last line, then the end of the reel. No title at the same time: it has its own word.
**Avoid:** A rough cut-out or wild hair: the edges show on the pale room. The tap button or comment-box at the same time. check-pills in the same reel.
**Example:** On "follow me for a new one every week", the room turns lavender on "follow" and a cursor presses Follow.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "pastel-word", fields: { text: "...", name: "...", handle: "..." } }] } }`.
It needs text: the word; name: profile name (injected); handle: handle (injected). Use words the person says.
2.5 to 4 s, medium energy. Captions: The profile card sits below the caption band; check a two-line caption.
