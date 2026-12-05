---
name: glass-widgets
kind: effect
moments: proof, number
---
# Glass widgets

Frosted glass widgets and mini artifacts (stats, profile, calendar, render bar) float around your head, with an optional "Edited by" pill near the bottom (off unless you opt in). look=simple for 3 widgets.

**Use it when:** The line sums up their work in numbers. The figure pops in among phone widgets, like a home screen.
**Where:** Both sides of the head, behind the speaker, from the top to mid-frame. Set captions to on, or they jump to the top and land on it.
**Goes with:** A steady shot with no title, because there is plenty to read. lean-in on the next line.
**Avoid:** Videos that are not about making content: it always says Rendering, 4K and Now editing. Close shots. liquid-glass-graph or apple-toggles nearby. Once a reel.
**Example:** On "38 videos from one afternoon", the tile with 38 pops in on "38" and the other widgets follow.

When a line calls for this, call `set_word_edits { edits: { effects: [{ say: "<the words it lands on>", effect: "glass-widgets", fields: { text: "...", title: "...", sub: "...", chart: "...", name: "...", handle: "..." } }] } }`.
It needs text: big number; title: stat tile label; sub: lines under the number, joined with |; chart: stats card: label::value::bar values, e.g. Signups::1.2K::3|5|8|13|21; name: profile name (injected from the plan profile); handle: handle (injected). Use words the person says.
3 to 5 s, medium energy. Captions: Widgets can reach chest height; read a check frame. If you opt in to the pill, it sits at 87% height below the captions.
