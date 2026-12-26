# كلمة — record of what was built

## Game rules implemented

- Four boards on one screen. Each board holds one secret five-letter Arabic word, has 6 tries of its own, and locks when solved.
- A guess is five letters. Feedback is standard Wordle counting: greens first (right letter, right place), then yellows taken from the letters left over, so repeated letters are counted correctly.
- The player picks the board: tapping a board makes it the active one. The keyboard and the letters apply to that board only; each board keeps its own tries, its own typed draft and its own keyboard shading, and switching boards mid-word keeps what was typed.
- Two players alternate turns on the same four boards. A turn ends when a guess is submitted or the 45-second timer runs out; changing boards does not end the turn.

### Points

- Green letter: 10 points per letter.
- Yellow letter: 5 points per letter.
- Solving a board: 20 points on top of the letter points.
- A board's header shows that board's running total. A player's score at the top is the sum of the points that player earned across the boards. Totals are always recomputed from the guesses, never carried over.

### Keyboard

- The keyboard is drawn inside the app (not the phone keyboard): the standard Arabic layout in three rows plus a fourth row with أ إ آ ئ ؤ, backspace and submit.
- Shading is per board and follows the board being typed into: grey = the letter is not in the word, yellow and green in those colours, and the strongest state wins when the same letter came back in two states. Shading resets with a new round.

### Arabic letter forms

Matching folds the variants so a player is not punished for spelling:

| typed | matches |
| --- | --- |
| أ إ آ ا ٱ | ا |
| ى | ي |
| ة | ه |
| ؤ | و |
| ئ | ي |

- Tiles always show exactly what the player typed; a green tile shows the answer's own spelling, so the solved word reads correctly.
- The keyboard offers the hamza forms as separate keys even though they match the same letter.
- Diacritics (including tanween) are ignored for length and matching, so مرحباً is a five-letter word.

## Word list

- **Answers: 1,000 words** (`ANSWERS` in `public/words.js`), kept in their proper spelling (ة, أ, ى, ؤ, ئ where they belong).
- **Accepted guesses: 16,611 five-letter forms** (`GUESSES`), stored normalized. Any real five-letter word is accepted as a guess, so a player is never refused a word that exists.

### Sources

1. **Hans Wehr dictionary wordlist** (a3f/arabic-wordlists, `hans-wehr.wordlist`, 34,552 entries) — the validity backbone for answers.
2. **Kalimna**, the Arabic Wordle word list (yoobie-doo/kalimna_arabic_wordlist, 10,027 five-letter words) — a second validity source and part of the guess dictionary.
3. **ArabEyes wordlist** (a3f/arabic-wordlists) — extra technical vocabulary, guesses only.
4. **Frequency ranking**: the Arabic OpenSubtitles frequency list (`hermitdave/FrequencyWords`, ar_50k) and an Arabic Wikipedia frequency list (a3f/arabic-wordlists, `arwiki.freqlist`) — used to rank candidates by how common a word is in real Arabic.

### Cleaning

- Diacritics and tatweel stripped before counting letters; only words of exactly five Arabic letters kept.
- Words starting with the definite article ال dropped from the answers (they stay valid guesses).
- A candidate had to be attested in the dictionary list, not just in the frequency lists.
- The whole ranked list was reviewed by hand: proper nouns, place names, month names, Wikipedia jargon (تصنيف، تحويل، مراجع، بوابة…) and awkward inflections were removed, which is why the answer list stops at 1,000 clean words.

## How to add words

- **A new answer**: add it to the `ANSWERS` array in `public/words.js` (proper spelling, exactly five letters). It is automatically accepted as a guess too.
- **A new accepted guess** without making it an answer: add its normalized form to the `GUESSES` array (أ→ا, ى→ي, ة→ه, ؤ→و, ئ→ي, no diacritics).
- Both lists live in one file, one word per quoted entry; the server and the browser read the same file, so a push to `main` redeploys with the new words.

## Modes

- **Pass and play** — two players on one phone, names entered at the start.
- **Bot** — solo against a bot that keeps the answers still consistent with the feedback it has seen, and sometimes guesses blind, so it is beatable.
- **Room by code** — one player creates a 4-letter room, the other joins from another phone. Rooms live in server memory, so they reset when the free instance restarts or sleeps.

## Notes on the free tier

- Render free tier: the service sleeps after about 15 minutes without traffic (the first visit afterwards takes a while to wake), and room codes are lost when the instance restarts.
