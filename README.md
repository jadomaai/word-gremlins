# Word Gremlins

A spelling-practice PWA. Each word is a "gremlin". Train it through four rounds
(peek & build, ghost letters, spot the saboteur, listen & write). Spell it right
from memory on **3 different days** and it's tamed. Tame a whole batch, beat the
boss, and the next batch unlocks. Tamed words ambush you later to check you still
know them.

**Flashcard words** (Settings): type, paste, upload or say (🎤 Say them) words already learned with
flashcards. Spoken words are matched against the word list; anything not on it is set aside. They count as tamed and join the daily check-ups.

**Lab** (🧪 Lab tab): rule gremlins for word endings (y → ied, -ed endings,
-cious/-tious) and homophones (there/their/they're, your/you're, of/off, to/too/two,
its/it's), punctuation (commas in lists, commas after openers, commas for extra information, inverted commas, apostrophes) and grammar (word classes). Score 7/8 on 3 different days to tame a rule; tamed rules get check-ups.

**Sentences** (✨ tab): Sentence Glow-Up, built in. Each sentence offers 3 gremlin challenges (shown by meaning and sound, never spelling). Gremlin words spelled right earn bonus stars, and a tamed word used correctly counts as a check-up. -ed and -cious/-tious words are checked against the Lab rules.

**Written test** (Play tab → 📝 Written test): makes a dictation test (one word per sentence, or 2–3 words per sentence) or 'write your own sentence' prompts from her current, in-training and tamed words. Run it on screen (the app can read each one aloud), print her sheet and an answer key, then mark it: missed tamed words escape back into training and correct ones count as a check-up.

**Word meanings**: every word has a child-friendly meaning, shown after each training answer, on the peek screen and when you tap a word on the Trophy shelf. Four *Word meanings* gremlins in the Lab (25 words each) practise matching words and meanings, filling gaps in sentences and writing the word from its meaning.

**Crossword** (Play tab → 🧩 Crossword): a new puzzle each time (about 8, 12 or 16 words) built from her words, with the meanings as clues. Type into the grid, check, reveal a letter, print with an answer key. Words solved without help count as a check-up; words that needed help come back for one soon. An unfinished crossword is kept for later.

Plain HTML/CSS/JS. No build step, no dependencies. Works offline once installed.

## Put it on GitHub Pages

1. Create a new GitHub repository (public, e.g. `word-gremlins`).
2. Upload everything in this folder to the repository root (`index.html` must be at the top level).
3. Repository **Settings → Pages → Build and deployment**: Source = *Deploy from a branch*, Branch = `main`, folder = `/ (root)`. Save.
4. After a minute your app is live at `https://<your-username>.github.io/word-gremlins/`.

## Install on a device

- **iPhone / iPad:** open the link in Safari → Share → *Add to Home Screen*.
- **Android:** open in Chrome → menu → *Install app* (or *Add to Home screen*).
- **Windows / Mac / Chromebook:** open in Chrome or Edge → click the install icon in the address bar.

## Notes

- Progress is stored on each device (localStorage). To move it: Settings → *Copy backup*, then paste on the other device and tap *Restore*.
- Use your own words: Settings → *Your own word list*. Optional `[brackets]` mark tricky letters, `|text` adds a hint.
- Updating: change the files, and bump `CACHE` in `sw.js` (currently `wordgremlins-v10`) so installed copies refresh. The version number shows at the bottom of Settings.
- Tip: switch off predictive text/autocorrect on the keyboard for best results (the app asks the browser not to offer suggestions, but some keyboards ignore that).
