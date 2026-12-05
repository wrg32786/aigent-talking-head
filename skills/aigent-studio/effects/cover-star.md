---
name: cover-star
kind: effect
moments: hook, name
---
# Cover star

You become a magazine cover, with the title behind your head and cover lines down the side. look=editorial for a classic warm cover.

**Use it when:** The speaker says who they are or what the video is about. They become a magazine cover with that as the title.
**Where:** The title behind the head at the top, short lines on the left from mid-frame down. Captions and titles hide.
**Goes with:** A still pose, eyes on the camera. A plain shot after it.
**Avoid:** A dark or busy wall behind the head, where the title is lost. Cover lines over 4 words. red-collage or split-headline nearby. Once a reel.
**Example:** On "I am Ana and I fix bad landing pages", the shot turns into a cover titled ANA on "Ana".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "cover-star", fields: { text: "...", lines: "..." } }] } }`.
It needs text: masthead; lines: cover lines joined with |. Use words the person says.
2.5 to 4.5 s, medium energy. Captions: Cover lines start at 50% height and run through the caption band.
