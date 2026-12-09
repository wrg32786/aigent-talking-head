# Icons for cards, overlays and marks

Read this when a card, overlay or brand card needs a small picture of an idea: money, growth, a lock, a message, a clock. These are options, not a checklist.

## What is on offer

The Lucide library: about 2,180 clean line icons (ISC license, the `lucide-static` package), each with tags. It has no brand logos. A product or company (Claude, Anthropic, Starlink, Skool, OpenAI) still takes its owner mark from `fetch_logo`, so the icon of a brand is never a lookalike.

| Tool | What it does |
| --- | --- |
| `find_icon` | Search by name or tag in plain words (`money`, `growth chart`, `lock`). Add `sheet: true` to get one labelled picture of the matches and Read it to compare silhouettes. `names` draws exactly the icons you list. |
| `make_icon` | Draws one icon as a PNG and SVG at the size, color and stroke width you choose. `style` is `plain`, `raised`, `extruded`, `glass` or `badge`; the last three render on Modal, like brand marks. The returned `brand` goes in `studio_set_selections.brands`. |

In an agent-made B-roll card (`add_broll`, kind `icon`) and in a diagram's `icons`, name the icon `lucide:<name>`. A motion scene takes `{{icon:lucide:<name>}}`. No file is needed. The older Tabler ids (`kit/icons/map.json`) still work beside them.

The effect library lists the same options as `icon:lucide`, `icon:plain`, `icon:raised`, `icon:extruded`, `icon:glass` and `icon:badge`.

## Choosing

- Words first: say what the line means, search it, and look at the sheet at the size it will have on a phone. A 24 unit icon that reads at 96 px may not at 40 px.
- Stroke width is a voice. Lucide draws at 2. One to 1.5 reads light and editorial, 2.5 to 3 reads bold and sticker-like. Match the weight of the type beside it.
- Color and finish come from the reel's look, not from the icon. Check contrast against the ground it sits on.
- Two icons for one idea read as clutter. One icon, one idea per card.
- If nothing in the library says the idea, say so and use words, a screenshot or footage instead.

## Credit

Every use is credited on the storyboard placement like any other source: `source: "lucide:<name>"` (several: `lucide:lock,shield-check`). The card shows it as `Lucide: <name>`. For a brand card the placement is `kind: "brand card"`, `id` the word. For a B-roll card it is `kind: "B-roll"` with the clip's file name.
