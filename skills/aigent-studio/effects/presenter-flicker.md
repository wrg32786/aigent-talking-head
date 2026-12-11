---
name: presenter-flicker
kind: spoken effect
moments: hook, reveal, transition
---
# Presenter flicker

You flicker for four frames: gone, in negative, gone, in negative, then back. The room stays still.

**Use it when:** A hard beat: the hook word, a reveal, the cut into a new point. Four frames, so it reads as you glitching, not the video.
**Where:** The person only, never the whole frame: the room behind does not change. A title on the person goes with them on the empty-room frames.
**Goes with:** A clean plate: a 3 to 10 second clip of the empty room, filmed from the same spot. The title flicker (set_word_edits titles flicker: true) on the same word.
**Avoid:** More than three flashes in one second: this flicker counts two; a white or black dip cut, a film burn or a flash scene one each. Studio refuses it (WCAG 2.3.1, the photosensitivity limit). A rough cut-out. More than three in a reel.
**Example:** On "never", the speaker flickers out and back in four frames.

When a line calls for this, call `set_spoken_effects { effects: [{ id: "presenter-flicker", start, end }] }, with times from get_spoken_words`.
0.17 to 0.25 s.
