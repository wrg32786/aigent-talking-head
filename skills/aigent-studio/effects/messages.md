---
name: messages
kind: effect
moments: proof, objection
---
# Messages

iMessage notifications pop in one after another, stacking up just above 61% height.

**Use it when:** The line is about what people write to the speaker: questions, doubts, praise. Each one pops in like a phone notification.
**Where:** Across the middle, just above the captions, which move to the top. In a close shot even one covers the mouth, so set it lower.
**Goes with:** lean-in on the answer. The quote card graphic instead, for one longer message.
**Avoid:** Invented praise, or real people's names. Three or more messages: they climb over the face. comment-box nearby.
**Example:** On "people keep asking me, how do you edit", a message reading "how do you edit" pops in on "how".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "messages", fields: { text: "..." } }] } }`.
It needs text: messages joined with |. Use words the person says.
2.5 to 4 s, medium energy. Captions: The stack ends just above the caption band; with long captions set y=0.55 or hide captions.
