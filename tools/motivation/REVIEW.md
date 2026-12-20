# Review of the ten English scripts

Scores are copied from `.work/review-<id>.json`. Column order: hook/arc, illustrations, tools, tone, spoken quality, safety, distinctness. Pass rule used by the gate: average of at least 4.5 and no score below 4.

Gate verdict (`.work/gate.json`): **CHANGES_REQUESTED**. Failing: consistency, low, money. The other seven pass but have open, non-blocking findings (listed below and in `.work/aggregate.md`).

| id | hook | illus | tools | tone | spoken | safety | distinct | avg | result |
|---|---|---|---|---|---|---|---|---|---|
| start | 5 | 5 | 5 | 5 | 4 | 5 | 4 | 4.71 | pass |
| failed | 5 | 5 | 5 | 5 | 4 | 4 | 4 | 4.57 | pass |
| morning | 5 | 5 | 4 | 5 | 4 | 5 | 4 | 4.57 | pass |
| burnout | 5 | 5 | 5 | 5 | 4 | 5 | 4 | 4.71 | pass |
| bigday | 5 | 5 | 5 | 5 | 4 | 4 | 4 | 4.57 | pass |
| compare | 4 | 5 | 5 | 5 | 4 | 5 | 4 | 4.57 | pass |
| grind | 5 | 4 | 5 | 5 | 4 | 5 | 4 | 4.57 | pass |
| low | 5 | 5 | 5 | 4 | 4 | 4 | 4 | 4.43 | FAIL |
| money | 5 | 4 | 4 | 5 | 4 | 5 | 4 | 4.43 | FAIL |
| consistency | 5 | 4 | 4 | 5 | 4 | 4 | 4 | 4.29 | FAIL |

Mechanical check (`check.py`): all ten pass; 2,062 to 2,288 words each.

## start
- Phone and timer conflict: the listener is likely playing the audio on the phone the script says to move away.
- Leftover hedge at the climax ("If you've already started, keep going. Otherwise,"), announced beats, lines over three sentences, a weakened "Tomorrow" callback, frequent "And" openers.
- Still weak: other scripts (grind close, consistency) borrow start's material.

## failed
- Overclaim in tool three, tool four day mismatch, "never a clock" stated as an absolute, a vague promise in the close ("you will be better at it").
- Echoes of real authors' famous lines, four-sentence lines, six "Imagine" openers, announced beats, evening-only timing.
- Still weak: overlaps with compare (highlight reel idea) and money (parents' reassurance); shared stock phrases.

## morning
- Refers to a circle and a slip before they are introduced, phone fence end point unclear, recap ignores the slip.
- Overlaps with consistency (fever, train-reading habit); the "Here are a few lines to carry" device is shared with failed and low.

## burnout
- Eight lines run four or five sentences, scene counter does not track, farmer introduced twice, duplicate rest request.
- Shared opening move with failed and money; "I see you" is stock therapy-speak. Low still sits in burnout's lane (fix belongs in low).

## bigday
- Valve line contradicts itself, sleep and ability claims read as overclaims, regret question leans toward going.
- Decision section breaks the tool run, worst-case tool drifts toward start's fear tool, spotlight beat repeats failed, several lines over three sentences.
- Still weak: shared phrase tics ("Say that with me", "stay with me").

## compare
- Hook/arc scored 4. "Do one" is followed by two tasks, the timeline section is thin, the race metaphor changes logic, tool five timing is muddled, toolbox is interrupted by a long section.
- Line 72 can sound like blame. Other scripts (money, failed) retell compare's arguments; compare's "thirty-day experiment" name clashes with money's tool.

## grind
- Illustrations scored 4. The Tejas scene is not believable, log arithmetic is off, the freelancer scene is thin.
- Close copies start's; "Now we come to the end" is a false ending; "shut-down" and "the dip" are used before they are explained; unhedged claim about the dip; heavy signposting.

## low (FAIL, 4.43)
- Tone scored 4. Height-jump simile (line 147), unconditional promise (168), daylight health claim (135), "Forever." can be misheard (35), crying framed as not sensible (43).
- Announced beats, no pause after "name it", nine dense lines, ambiguous "lamp" and stacked close tasks.
- Still weak: echoes of consistency, failed, grind and burnout.

## money (FAIL, 4.43)
- Illustrations and tools scored 4. Recap renumbers the tools, "do the first hour" inside a pause, "I'll wait" with no real wait, fears filed in the proof ledger.
- Tree image misfires, dinner scene told twice, peer section retells compare, shop owner dropped, mixed images.
- Still weak: shared stock phrases and opener; sapling echoes burnout's farmer.

## consistency (FAIL, 4.29)
- Illustrations, tools, safety scored 4. Fever contradiction, "never miss twice" vs allowed gap, cross drawn before the work, close wording to a published habits book.
- Kavya repeats Neha and start's timer payoff, Neha resembles morning's Sneha, borrowed phrases from start, low and failed, tiredness interlude in burnout's lane, shifting time of day.
- Still weak: lowest average of the set.

## Manual fixes after the review loop (not re-reviewed)

The loop was ended after five passes. The three failing scripts were then fixed by hand against their last review findings:

- **low**: removed the "jump from a height" simile (now "walk on stage"); "a hard stretch has an end" became "can end"; daylight claim recast as experience; "Forever." line split so it can't be misheard; removed the crying line and the announced beats; added a pause after "Right now I feel..."; the evening count is written or thought, not said aloud; removed the borrowed trusted-person list, "verdict", the papers image and the waiting line; new hook image; the close asks for one thing, with the walk and the message as optional extras.
- **money**: recap now follows the teaching order (family talk, ledger, proof folder, thirty-day experiment, worry time); no more "I'll wait"; first hour no longer sits inside a pause; worry tool folded into one line; saplings planted in the same season; dropped the shop owner, the retold dinner scene and the compare-style head-start line; "kept watering" ends the roots image; new opening line.
- **consistency**: fever contradiction fixed (half-asleep test, placed before the decision); "never miss twice" reconciled with the allowed gap; the cross is drawn after the work; habit-stacking and identity lines reworded away from a published book's phrasing; Kavya has her own detail (the login-button note); duplicate "Never miss twice" lines merged; Neha renamed Pooja; timescale and time-of-day fixed; borrowed phrases replaced.
- **compare**: its mute tool is now "a thirty-day mute", so "thirty-day experiment" belongs only to money.

Backups of the three scripts before these edits: `.work/<id>.before-manual.txt`.
