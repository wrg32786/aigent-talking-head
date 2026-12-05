---
name: match-cut
kind: effect
moments: hook, name
---
# Match cut

News pages cut on one word, locked in a red box behind your head.

**Use it when:** The line names something everyone talks about. Newspaper pages flash by with that one word boxed in red.
**Where:** The whole room becomes a page, the word just above the head. Set captions to off if they show the same word.
**Goes with:** A plain, still shot after it. No title and no other word behind the head at the same time.
**Avoid:** Flashing that some viewers cannot watch: eight pages in two seconds. Holding it longer, since people then read the small print, which is about video editing. A rough cut-out. Once a reel.
**Example:** On "everyone is talking about Claude", pages flash by behind the head on "Claude", with the name in a red box.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "match-cut", fields: { text: "..." } }] } }`.
It needs text: the word. Use words the person says.
2 to 3.5 s, high energy. Captions: Behind the head.
