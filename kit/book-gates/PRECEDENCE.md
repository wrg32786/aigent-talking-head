# Resolving book rules in Studio

A beat can need a readable caption, a motivated cut and several reference treatments at once. Compare proposals only when they concern the same edit decision at the same location. Keep independent decisions and measurements. For example, a legitimate reference transition count still leaves the editor responsible for the motivation of each seam.

## Decision order

1. Preserve reference richness and the inventory of the edit. A readability repair may move or resize a graphic, stagger entrances, re-pair type or retime a shot. It cannot subtract an effect, transition, title, face, mark or insert to meet a count or clear space.
2. Preserve legibility, the recorded words, the caption floor, reading time, safe areas and face clearance.
3. Preserve the authored plan, spoken evidence, source, placements and the user's locks. The existing pin guards control writes.
4. Hold each B-roll insert through the measured floor for its role.
5. Cut on the thought, emotional turn or arrival of information. Keep the close to one takeaway and ask.
6. Use the approved look, including the role palette, open letterforms and flat fills.
7. Follow the frame-measured reference's motion, treatment counts and placement.
8. Apply composition, hierarchy and intensity to the spoken idea.
9. Apply discretionary pacing, beat alignment, density caps and spacing.

First intersect beat type and duration. Then use the order above. Resolve an equal-rank opposing demand using measured observations of that target on the same kind of beat. Exact evidence ties use ascending rule ID. There is no model call, random choice or input-order preference. The policy table, compared targets, participating IDs and reference windows live in `precedence.json`. `precedence.cjs` is the public entry for `scopeOf`, `activeRules`, `conflicts` and the system rule list. `broll-hold.cjs` exports `brollHold`. The contract returns original input rules from `activeRules`.

### Scope and evidence

- Studio's opening and closing locations become hook and CTA. Number becomes proof, name becomes name drop, reveal becomes payoff and transition becomes seam. A role decision addresses a title layer across the reel. A motion decision uses the beat under its cue. A reference comparison can constrain a beat or the entire reel.
- Bands are half-open intervals in seconds. The default spans every nonnegative duration. A dead-stretch proposal starts at 3 seconds. A seam is an instant within its surrounding beat. A cut-faster proposal with a known `proposedDuration` remains available when that duration meets the shot floor.
- The two insert rules have separate opportunities. A placed ordinary shot uses the ordinary floor. An explicit payoff, hero B-roll, or a shot over a reveal uses the longer floor. A spoken line's hero *word* alone does not classify its picture as hero B-roll. The Studio plan retains decisions at each actual insert or panel, and records the absence of an applicable location.
- `activeRules(beat, rules, refs?)` accepts candidate proposals. Pass a target such as motion to compare only that decision on a multilayer beat. An effect budget is a competitor when it would limit the measured treatment. A plan-fidelity constraint is a competitor when the proposed change would alter an authored cue. Together, the book and system catalogues are the *possible* demands for the exhaustive audit. The presence of a reader in the catalogue does not establish a measurement failure. An unmapped installed rule fails the audit. A new incompatible direction also needs a named resolution, even if its numeric rank is lower.
- For the equal-rank above-head and beside-head alternatives, count `titles[].vs_head` observations with timestamps in the annotated windows for the requested beat. Ref1 has a beside-head accent on its talking point at 11.97 s and on its close at 38.83 s. Ref2 has above-head hook words at 0.50, 1.25 and 1.50 s and above-head CTA words at 49.84 and 51.34 s. Both studies are used by default. A supplied study contributes only its measured observations on a matching window. An unsampled role supplies zero votes. No unobserved placements are inferred for list or name-drop beats.

## Book and reader coverage

| Book | Compiled decisions and scope | Existing evidence and interaction |
|---|---|---|
| Cashvertising | `desire-hook` on hook, `backed-claim` on spoken beats, `one-ask` on CTA | Pitch, script and the judge's words, names and key-word rows ground the benefit and the action. |
| Made to Stick | `concrete-opening` on hook, `one-core` on CTA | Stick and pitch share the specific opening and single close with Cashvertising. |
| Designing with Type | `title-hierarchy` per role, `pair-contrast` across the reel | Type sense, caption-floor, title size, clean letters and family coverage. |
| Typography Principle | `voice-by-role` per role, `consistent-pair` across the reel | Distinct and recurring faces are compatible. Reuse a distinct display and reading pair. |
| Graphic Design Bible | `poster-lead` per picture beat, `colour-system` across the reel | Type-sense lead and palette checks, authored layouts, eye colours and the look. |
| Visual Design | `attention` per picture beat, `colour-contrast` across the reel | The same lead and complementary foreground/background lightness; safe and face solvers retain the supporting layers. |
| In the Blink of an Eye | `thought-end` at each seam | Cut sense, eye cut-on-word and the judge's reference cut positions. |
| Grammar of the Edit | `motivate-cut` at each seam | Edit sense checks the reason for each transition even when its reference count wins. |
| Edit Better | `pace` on the beat | Edit sense covers pacing, read-over-talk, exit alignment, transition share, section grade and the voice/music balance. |
| Reel Craft | `reading-hold` on text-bearing beats, `broll-min-hold` and `broll-payoff-hold` on placed inserts | Craft-sense read time, last line/word and stillness. The two insert rules measure the insert or filled panel on the output clock. |
| Motion Design Toolkit | `ease-depth` per moving element | Eye kinetic, behind and transition findings; reference-motion, title-moves, collisions and masks. |
| The Visual Story | `intensity` per picture beat, `reference-rhythm` across the reel | Cut sense, the two-way eye comparison, the intensity of the spoken turn and motion distribution. |

Existing system sources include `kit/library/eye-compare.mjs` and both eye studies, `kit/studio/{beat-plan,ref-clusters,ref-motion}.mjs`, `kit/title-moves.cjs`, `kit/caption-floor.cjs`, `kit/safe-areas/`, `kit/placing.cjs`, `kit/text-check.cjs`, `kit/craft-sense/`, `kit/type-sense/`, `kit/blob-check.cjs`, `kit/studio/judge.mjs` and `kit/plan-fidelity/`. The flat-clean-type and kalylsfilms skills describe the finish. The judge's word timing, text gaps, facial/text overlap, grade/luma, sound, cut integrity, attribution and page/still/camera fidelity continue to test their own targets. For example, adjusting the bed under the voice and retaining a hero insert impose compatible demands on different tracks.

## Conflict table

The table groups pairs sharing the same resolution. On a fixed-duration timeline, an unsatisfied hard floor or pin remains a located failure.

| Rule A | Rule B | Where they clash | Resolution | Scope |
|---|---|---|---|---|
| Preserve richness | Simplify by removal | A crowded frame or density warning suggests deleting a layer | Keep every treatment. Move, resize or stagger it, or report the remaining conflict. | All beats and layers |
| Backed claim, judge words | Invent promise | The desired hook or benefit has no evidence in the take | Use a concrete spoken detail. Ask for missing evidence. | Spoken beats |
| One ask, one core | Extra ask | The reference ending or ad convention adds a second ask | Use the spoken action and benefit. Copy the visual timing. | CTA |
| Intensity | Grid cadence | Uniform picture changes flatten the peak | Put contrast on the reveal and sync accents inside the hold. | Picture beats |
| Named mark | Budget on name | Six-second spacing would move a real mark off its name | Keep the genuine mark on cue and move the discretionary treatment. | Name drop |
| Ordinary or payoff insert hold | Pace, judge cut-faster, dead stretch | Shortening would cross the floor | Extend the same shot. Add a motivated within-shot change for pacing. | Placed B-roll, including panels; dead stretch from 3 s |
| Ease/depth, reference rhythm, eye richness, ref-motion, cluster coverage | Effect spacing, judge density | Kinetic clusters or transitions at the measured frequency exceed a generic cap | Spread treatments across eligible cues. A measured transition floor can supersede the one-in-ten blend cap when the counts actually conflict. | Matching motion or reel count |
| Plan fidelity | Reference treatments, effect spacing, judge density | A camera move or cue would change a signed layout | Keep the authored cue. Use another eligible cue or revise the plan. | Authored treatment |
| Plan fidelity | Poster lead, attention | Two leads compete with the named hero | Keep the authored lead. Resize or stagger the support. | Picture beat |
| Caption floor | Title hierarchy, voice by role, literal reference caption size | Subordination or reference matching would shrink the caption below its floor | Enlarge or space the lead. Keep the caption legible. | Caption/support layer |
| Face/safe zone, text collision | Ease/depth, title-moves | Reference plane or chest placement covers the eyes or another line | Reposition on the reference plane or stagger entrances. | Overlapping layers |
| Thought end, motivate cut | Beat sync, reference seam | A grid cut falls mid-thought | Move the cut to the thought boundary. Time a separate accent to the beat. | Seam |
| Reading hold, judge words | Title at cut | An exit snapped earlier loses the final word or its reading time | Move the entrance earlier where possible. A shortened exit must retain reading and last-word holds. | Title or caption |
| Ref2 role palette | Colour system, eye title-colour cap | Gold, red-orange and white can appear to be three competing headline inks | Count its two measured inks and allow white support. An unrelated third hue or fourth colour still fails the eye count. | Ref2 only |
| No lime | Literal ref1 hue | A literal sample selects the lime lead | Use the approved accent for the same emphasis. | Look |
| Open type | Literal reference font | The matched face closes up at phone size | Re-pair by weight and width with open letterforms. | Type |
| Flat type | Contrast by glow | Adding an outline or glow would change the chosen finish | Reposition on a calmer background, change lightness or increase open spacing. | Type |
| Above-head reference title | Beside-head reference title | Both placements fit the available space and have equal rank | Count measured same-beat positions in the reference windows. Break equal evidence by stable ID. | Picture beat with a free title position |

## Insert hold measurements

We inspected frame-numbered source MP4s against the studies' cuts. Frames are zero-based. Each span includes its first frame and excludes the first frame of the next shot. The counting unit is one uninterrupted shot. Caption swaps and changes to the lettering within the same takeaway card keep that shot continuous.

| Reference | Use | Source frames | Frames per second | Hold |
|---|---|---|---:|---:|
| DfcnXbpOozx | Supporting illustrated notebook | [309, 350) | 30 | 1.367 s |
| DfcnXbpOozx | Supporting overhead work surface/phone | [923, 968) | 30 | 1.500 s |
| DgX1p06g24W | Microphone with windscreen | [356, 382) | 23.976 | 1.084 s |
| DgX1p06g24W | Microphone face | [382, 408) | 23.976 | 1.084 s |
| DgX1p06g24W | Receiver | [408, 434) | 23.976 | 1.084 s |
| DfcnXbpOozx | Takeaway card building “creativity … a skill” | [787, 857) | 30 | 2.333 s |
| DfcnXbpOozx | Staged two-figure picture carrying that payoff | [857, 923) | 30 | 2.200 s |

The editorial choice is the shortest observed hold in each group, floored to Studio's 0.01 s precision. The resulting floors are **1.08 s for ordinary B-roll** and **2.20 s for payoff or hero B-roll**. Both payoff samples come from ref1. Ref2's three sequential microphone details count as three ordinary evidence shots. Their combined sequence is longer than any single detail. The sample supports an editing floor for this kit; it does not establish a population estimate.

To reproduce, read the source frame rate with `ffprobe -select_streams v:0 -show_entries stream=r_frame_rate,nb_frames`. With FFmpeg's `drawtext=text='%{n}'` before the `select` filter, inspect the adjacent frames on both sides of each boundary above. Use the native frame rate without temporal resampling. The frame spans in `insertSamples` are the inputs to the floor calculation.

The lane planner and the bounded revision extend the original image, movie or filled card. They check source room, the next insert, the reel end and card locks. When the far edge is occupied, a free onset can move earlier within the same spoken beat. The reference slot's onset and a pinned onset stay anchored. An unavailable extension leaves a measured reason for the editor. Pre-render measurement uses the assembled timeline and measures the longest uninterrupted exposure within the reel, accounting for full-frame inserts drawn over it. The frame judge carries the assembled hold measurements for both clips and filled panel cards, even when the panel lives in the overlay. A pacing row can pass a long shot held exactly at its floor only if every reported long interval is explained and the independent overall cut-rate check passes. This hold measurement describes uninterrupted timeline occupancy. It does not estimate the fraction of an insert revealed through a fade or an opaque overlay.
