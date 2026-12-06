---
name: comment-box
kind: effect
moments: cta
---
# Comment box

An Instagram comments sheet above your head types your word, posts it, gets a heart and your reply. look=bar for the old bottom bar.

**Use it when:** The line asks people to comment one word to get something. They see what to type and what comes back.
**Where:** Above the head, its lower edge behind the hair. Set captions to on, or they jump to the top and cover the sheet.
**Goes with:** The last line of the reel, with the word said as it types. No title at the same time.
**Avoid:** A promise nobody will keep. The tap button, the messages effect or another ask at the same time. A head high in the frame.
**Example:** On "comment GUIDE and I will send it", the sheet opens on "comment" and types GUIDE.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "comment-box", fields: { text: "...", reply: "...", chip: "...", handle: "..." } }] } }`.
It needs text: the comment word; reply: reply line; chip: reply link chip; handle: your handle (injected from the plan profile). Use words the person says.
2.5 to 4 s, medium energy. Captions: The default sheet is above the head and safe; look=bar sits at 80% height and needs captions off.
