# Studio design

This is the design language for aigent-talking-head Studio, the local editor. Read it before changing the page. The AIgent brand stays; we quiet the chrome around it so the footage and the Look can lead.

Tokens and the wider world live in the AIgent design system. This file is only about Studio.

Taste judgment in this pass draws on unslop by Damir Sokolovsky ([@heydamir](https://github.com/heydamir/unslop), CC BY 4.0) and on the gemini-frontend-design skill, adapted to our stack and rules. We do not copy another product's look.

## Direction

- **Product.** A local editor that turns a person's talking-head footage into a short ready to post. Captions stay off the face. B-roll follows what they said.
- **Character.** Editorial, nocturnal, exact.
- **World.** A late-night edit bay: darkroom surfaces (cool neutral greys), Paper-cream light, ember only as room light, teal only as instrument light.
- **Moments.** Two places carry the colour and the craft: the footage (or the live camera) as a stage on Start and Recording, and the Look tiles on Picture, which already show a real talking head in each style. Chrome stays quiet around them.
- **Signature.** One Sofia Extra Condensed title with a short teal rule, once per screen, not on every subsection. The product's own tell is typography that never covers a face.

Do not describe the UI as clean, modern, sleek, minimal or premium.

## Locked rules

These are not taste. Do not relax them for a bolder title or a denser layout.

- Captions and titles stay off faces. Words are never cut.
- The stack is React, StyleX, Headless UI, Open Props and Astryx only. No Tailwind, no Three.js, no new CSS framework in the Studio UI. (The B-roll render pipeline is separate and may use Canvas.)
- Keys stay on this machine. No analytics. Buffer stays drafts. No auto-posting.
- In repo mode, B-roll never goes full screen, never shows plain text, never shows README text.
- JetBrains Mono stays on instrument readouts (job names, timers, status). It does not go on headlines.
- Keep the wordmark, the darkroom base `#0e0f11`, Paper `#f1e8dc` for the light theme, teal (`#5cf9e2` / `#0b8168`), ember as light, Hanken Grotesk and Sofia Sans Extra Condensed. Quiet the glow and the extra uppercase sections; do not strip the brand.

## Colour and type

- Dark theme is the native one. Light theme is the same world in daylight, not a second product.
- Dark is the darkroom set: base `#0e0f11`, surface `#141518`, raised `#1c1e22`, video mat `#1e1e1e` (a true grey behind every picture and video), hairline `rgba(255, 255, 255, 0.09)`, field edge `#6a6d74` (inputs, selects and text boxes only: 3:1 on every dark surface), text `#ece9e4`, muted text `#9a9da3`. They live in `studio.css` and `theme.js`; the chat page (`static/chat.html`) declares the same values in its own `:root`.
- Primary actions are a solid fill, no gradient and no coloured glow. On dark: the text colour `#ece9e4` as the fill, with base `#0e0f11` text. On light: solid teal `#0b8168` with white text. Teal as a glow or a 28px halo is out.
- One accent per screen. Teal marks the selected step, the selected mode or Look, or the one number that matters. Connect agent, Vault and quiet chrome do not also wear the accent.
- Display face: Sofia Sans Extra Condensed, then Arial Narrow, then sans-serif. Never Impact, even as a fallback. Impact must not ship in a video either.
- Body face: Hanken Grotesk. Instrument face: JetBrains Mono.
- One display title per screen (the signature). Other section titles are ordinary headings: sentence case, no teal rule, smaller than the signature. Teardowns keeps "Teardowns" as the signature; Look library, Combine a look and Template Library are ordinary headings.
- Interface labels are sentence case. Status and layer badges may stay short and quiet.

## Layout

- A first visit, or a visit with no saved "open" preference, starts with the chat away so the editor is the page. A `#chat` link, or a saved "open", opens it. While the chat is away, a new message marks the chat button. With no agent connected, do not make an empty chat column the first thing a person sees.
- The chat starts narrow so the work gets the room: 380 px on the chat page with the storyboard taking the rest, 340 px docked on the step-by-step page. Its width is the person's to set: a bar between the chat and what sits beside it, dragged or moved with the arrow keys, a double-click to reset, the size kept in the browser (`studio.panels`). The grip stays quiet until hover, focus or a drag, then it takes the accent. Under 901 px wide there is no bar. All of it is `kit/studio/web/src/panels.js`; a new resizable panel goes there, not into the page files.
- The four Start / Teardowns / Picture mode choices sit in a 2-by-2 grid (Just my footage, Recreate it, Copy the look, Borrow a few parts). The saved mode value `off` is labelled Just my footage.
- On a phone, keep a compact wordmark so the product is still named. Under 390px wide there is no room for both, so the job name wins and the wordmark gives way. The job name must not collide with the icon row, and the step footer must not cover the footage-link field. Leave scroll room above the footer on every screen, including a short 1280x720 desktop.
- Until you pick a theme, the page starts in the device theme (prefers-color-scheme). A saved choice in `studio.theme` wins.
- Draft stays off, with a reason on the page, when the tools it needs are not installed. Do not leave an enabled Draft that does nothing.
- "Use a recording" opens the Recording tab; keep a clear way back to Start. Picking "A GitHub repo" still needs your footage, and the page should say so.
- The product name is AIgent Studio. Do not rename it to Talking Head Studio.
- Footage wells and the recording stage are the one rich moment on Start and Recording: more stage, less equal-card noise.
- Prefer a 4px spacing rhythm.

## Copy

- Plain words. No em dashes. No terminal commands on the page.
- Mode words are the same on Start, Teardowns and Picture, and in anything an agent reads. The API value stays `off`.
- "b-roll" on the page is written "B-roll".

## What to leave alone

- Do not restyle on-video captions, titles or graphics here. Those have their own keep-off-face rules and tests.
- Do not add a third body font, a new icon set for chrome, or motion that loops or uses `transition: all`.
- Unslop's "no 800 weight, no uppercase display, no glow at all" would strip the brand if taken literally. The wordmark and the one signature title may stay heavy. Ember as room light may stay, quietly.
