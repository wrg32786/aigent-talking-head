---
name: uninstall
kind: effect
moments: objection, transition
---
# Uninstall

A glitchy uninstall bar breaks the frame apart.

**Use it when:** The line says something was deleted or dropped. A bar fills up and the picture breaks apart with it.
**Where:** A bar across the top, over the hair in a close shot. The glitch covers the whole frame. Captions stay.
**Goes with:** A cut on its last frame, into a calm and clean shot. No title at the same time.
**Avoid:** Sad or quiet lines. Another glitch effect or glitch cut within 5 seconds. Important words in the last half second. Once a reel.
**Example:** On "I deleted every editing app", the bar starts filling on "deleted" and the picture breaks apart as the line ends.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "uninstall", fields: { text: "..." } }] } }`.
It needs text: bar label, default Uninstalling.... Use words the person says.
1.5 to 3 s, high energy. Captions: Bar at 16% height; works with no face.
