---
name: tier-list
kind: effect
moments: claim, name
---
# Tier list

A tier list drops in front of you and your item flies into S tier.

**Use it when:** The speaker ranks options and names a winner. The pick flies to the top row of the board.
**Where:** The board covers the chest and stomach, the question sits above the head. Captions and titles hide.
**Goes with:** lean-in after it, while the speaker says why it won. A plain shot before it.
**Avoid:** Close shots: the chin hides the top row, where the winner lands. More than 4 rivals, or a ranking nobody can defend. Once a reel.
**Example:** On "a notebook beats every app I tried", NOTEBOOK flies into the top row on "notebook".

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "tier-list", fields: { title: "...", item: "...", others: "..." } }] } }`.
It needs title: question title; item: item that lands in S tier; others: other items joined with |. Use words the person says.
3 to 4.5 s, medium energy. Captions: The board covers mid-frame and the caption band.
