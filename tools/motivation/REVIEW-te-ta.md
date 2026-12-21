# Telugu and Tamil motivation scripts: final review summary

Round-2 reviewer verdicts (no round 3 was run) and the final `check_lang.py` result.

## check_lang.py

Final result: `OK: no violations` (exit 0). Latin letters, wrong script, lines over 40 words and paragraph counts are all clean.

Line count note: `ta/failed.txt` has 149 lines against 148 in English. `check_lang.py` does not flag this, because it only enforces paragraph count. Paragraphs match (18).

## Per-file verdicts (round 2)

Counts are lines / paragraphs, with the English counts alongside.

| File | Verdict | Lines / paras | English lines / paras |
|---|---|---|---|
| te/start | PASS | 173 / 21 | 173 / 21 |
| te/failed | PASS | 148 / 18 | 148 / 18 |
| te/morning | PASS | 184 / 35 | 184 / 35 |
| te/burnout | PASS | 155 / 15 | 155 / 15 |
| te/bigday | NEEDS_CHANGES | 147 / 47 | 147 / 47 |
| te/compare | PASS | 166 / 16 | 166 / 16 |
| te/grind | PASS | 150 / 18 | 150 / 18 |
| te/low | NEEDS_CHANGES | 167 / 19 | 167 / 19 |
| te/money | NEEDS_CHANGES | 151 / 24 | 151 / 24 |
| te/consistency | PASS | 167 / 18 | 167 / 18 |
| ta/start | PASS | 173 / 21 | 173 / 21 |
| ta/failed | NEEDS_CHANGES | 149 / 18 | 148 / 18 |
| ta/morning | NEEDS_CHANGES | 184 / 35 | 184 / 35 |
| ta/burnout | NEEDS_CHANGES | 155 / 15 | 155 / 15 |
| ta/bigday | PASS | 147 / 47 | 147 / 47 |
| ta/compare | PASS | 166 / 16 | 166 / 16 |
| ta/grind | PASS | 150 / 18 | 150 / 18 |
| ta/low | NEEDS_CHANGES | 167 / 19 | 167 / 19 |
| ta/money | NEEDS_CHANGES | 151 / 24 | 151 / 24 |
| ta/consistency | PASS | 167 / 18 | 167 / 18 |

Totals: 12 PASS, 8 NEEDS_CHANGES. These findings were not applied. They are wording or meaning issues, not mechanical violations, and the task allowed no further review round.

## Remaining findings

### te/bigday
- Line 75: "బ్యాట్ను తట్టుకుంటాడు" means "endures the bat". The English is "taps the bat". Suggested fix: "బ్యాట్ని తడతాడు. ఫీల్డింగ్ చూస్తాడు."
- Line 134: "పశ్చాత్తాపమా" is formal, and the long question is hard to follow by ear. It is the key question of the Imran section. Suggested fix: "వెళ్ళి ఇబ్బంది పడ్డానే అని బాధపడడం, లేదా ఉండిపోయి ఏమయ్యేదో అని ఆలోచిస్తూ బాధపడడం, ఏది భరించడం తేలిక?"
- Line 145: "ఆచరణాత్మకమైన పనులు" is textbook register in a spoken script. Suggested fix: "కాబట్టి ముందు రోజు సాయంత్రమే, చేయాల్సిన పనులు చేసేయి."

### te/low
- Line 67: "మార్చగలనని తెలుస్తుంది" is first person, but the listener is addressed as నువ్వు. Suggested fix: "నీ చుట్టూ ఉన్న లోకంలో ఇంకా ఏదైనా మార్చగలవని తెలుస్తుంది."
- Line 72: "నీ నీకోసం" has a doubled నీ that TTS will read as a stutter. Suggested fix: "ఇప్పుడే, నీకోసం చేసుకునే చిన్న పని ఏంటో ఎంచుకో, ఈ రోజే చేయి. ఒక్కటే. లిస్ట్ కాదు."

### te/money
- Line 53: "ఆ మనిషి తన గదికి వెళ్ళి…" has no clear referent, and the ending is masculine. Suggested fix: "ఆ ప్రశ్న విని నువ్వు నీ గదికి వెళ్ళి ఇంకా బాధపడతావు. కానీ అక్కడ కూర్చున్న అమ్మానాన్నలు కూడా అలాగే బాధపడతారు."
- Line 54: "మీ అమ్మానాన్నలు" uses formal మీ in a నువ్వు script. Suggested fix: "నీ అమ్మానాన్నలు నీ శత్రువులు కాదు." Keep మీరు at line 62.

### ta/failed
- Line 165: "மதிப்பீட்டுக்கு அப்புறம்" is the written "evaluation" word. Round 1 asked to remove it at lines 60 and 122, and this occurrence was missed. Suggested fix: "கேள்வி எழுதினதுக்கு அப்புறம்".

### ta/morning
- Line 200: "நாளைப் பத்தி யோசிக்கறீங்க" is heard as "thinking about tomorrow". The source is thinking about the day that passed. Suggested fix: "இன்னிக்கு நாள் எப்படி போச்சுன்னு யோசிக்கறீங்க."

### ta/burnout
- Line 138: "வேண்டாத்தை" sounds like "the unwanted thing". Suggested fix: "ஒரே ஒரு வேண்டாம்னு தேர்ந்தெடுத்து, இன்னிக்கே சொல்லு."
- Line 163: "திருப்பிப் போடுற" means flip or turn over, not "put back". Suggested fix: "கொஞ்சம் திரும்ப நிரப்புற நேரம் வந்துடுச்சு."

### ta/low
- Line 14: "கட்டங்கள் நகரும்" says phases will move. The safety rule requires "can", not "will". Suggested fix: "எப்போன்னு சொல்லாட்டியும், கட்டங்கள் நகரலாம்."

### ta/money
- Line 158: "உங்களைப் புறக்கணிக்கறது கஷ்டமாயிடும்" has no subject and reads as "you ignoring yourself". Suggested fix: "ஒரு நிஜமான திறமையை உருவாக்கும்போது, மத்தவங்க உங்களைக் கண்டுக்காம இருக்கறது கஷ்டமாயிடும்."
- Line 106: the friend is the subject of the verb, so it reads as the friend stinging. Suggested fix: "ரெண்டு மடங்கு சம்பளம் வாங்கற ஃப்ரெண்டைப் பாக்கறது வேற மாதிரி குத்தும்."
- Line 149: "சரியா இல்ல." can be heard as "something is wrong". Suggested fix: "ஒண்ணும் பர்ஃபெக்டா இல்ல. சில நாள் தவறவிடறாரு, திரும்ப ஆரம்பிக்கறாரு."

## Still weak

- The 8 NEEDS_CHANGES files above. Each has the fix text the reviewer proposed.
- The ta/low line 14 finding is a safety-wording issue ("can", not "will") and should be fixed first.
- The reviewers gave no general "weak area" notes beyond these per-line findings.

## Native speaker check

The reviews were done by AI reviewers on text only. A native Telugu speaker and a native Tamil speaker should still listen to the final audio before release. Register, pronunciation, TTS pacing and tone cannot be confirmed from the text.
