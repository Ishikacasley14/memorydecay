# MemoryDecay

**Study what you are about to forget.**

Most study planners sort topics by deadline. MemoryDecay sorts them by how much you have probably forgotten. It gives each concept an estimated memory half-life, works out how likely you are to recall it right now, and puts the weakest concept at the top of today's list. Each quiz answer updates the estimate.

**Live:** https://memorydecay.serverpod.space

Built for EchoVerse 2026.

> The recall percentages come from a small model that starts from a simple rule and learns from your answers. They are not measurements of anyone's memory, and they have not been validated on real learners.

## The model

```
R(t) = 2^(-t / h)
```

| Symbol | Meaning |
| --- | --- |
| `R` | estimated probability that you can recall the concept, from 0 to 1 |
| `t` | days since you last learned or reviewed it |
| `h` | half-life in days: how long until `R` falls to 50% |

If you know the form `R = e^(-λt)`, this is the same curve with `λ = ln(2) / h`. Half-life is easier to explain: "after 4 days, it's a coin flip."

**The model learns `h` from your answers**

```
log2(h) = s + shift + up × (correct answers) + down × (missed answers)
```

`s` is log2 of the half-life that a concept starts with, normally 4 days. The three weights `shift`, `up` and `down` are learned.

- **Before your first answer** they are 0, 1 and −1. Adding 1 to `log2(h)` doubles `h`, so the app starts as a simple rule: double after a correct answer, halve after a miss.
- **After every answer** the app trains again on all your answers, inside your browser. It looks for weights that make those answers likely, with a penalty for moving far from the start. Few answers move them a little, many answers move them further.
- **One answer helps every topic.** If you remember something the model expected you to forget, all your half-lives get longer.
- **Slips:** the model allows an 8% chance of a wrong answer on something you know.

Example with `h = 4`, six days after the last review: a correct answer gives 11 days, a missed one gives 1.6 days. Two days later the estimates are 89% and 42%. The review clock restarts after both, because after a miss you have just read the explanation.

The **Analytics** page shows the learned values and, after 10 answers, an honest score against the simple rule and your average.

**Difficulty.** A topic rated hard starts with a half-life one third shorter, and an easy one with half as much again, so harder topics come back sooner. After that, only your answers count. These factors are guesses, like the 4 days.

**When is a concept due?** When `R` is below 70%. Solving `2^(-t/h) = 0.7` for `t` gives `t = h × log2(1/0.7) ≈ 0.515 × h`, so a concept with `h = 4` is due after about 2.06 days.

| Estimated recall | Label | Due? |
| --- | --- | --- |
| below 50% | Urgent | yes |
| 50% to below 70% | Needs attention | yes |
| 70% and above | Stable | no |

The fixed numbers are in [`core/config.js`](memorydecay_server/web/app/js/core/config.js). Half-life is always kept between 0.5 and 365 days.

## Explore Knowledge

The **Explore** page is a shared catalog of topics that learners can copy into their own library.

| What | Count (`npm run catalog` prints it) |
| --- | --- |
| Subjects | 10 |
| Concepts, each with an explanation, difficulty, prerequisites and a source link | 110 |
| Concepts with a ready quiz | 40 |
| Quiz questions | 80, of which 32 include code |

- **Find:** search as you type, filter by subject, difficulty, quiz or bookmark, or browse subject, topic and concept.
- **Learn:** read the explanation, see what to learn first, follow the source link.
- **Remember:** add the topic, take its quiz, and the app estimates recall and schedules the next review. Only the first question of a topic changes the estimate; the others are practice.
- **Generate a study set:** pick a topic, a category and a level. The app gathers questions from Open Trivia DB and its own catalog, you choose which to keep, and the model tracks them. If Open Trivia DB can't be reached, the app's own questions take over.
- **Look further:** search Wikipedia and see related topics from Wikidata.
- **Draft flashcards with AI, without a key or a fee:** the app writes a prompt around the source text, you run it in any assistant and paste the reply. Each card must quote the source, the app looks the quote up, and you approve each card before it is saved.

**Content and licences.** The explanations and questions were written for this project with Claude. The coding questions are original: they follow the "implement it in NumPy" style of sites such as TensorTonic, whose terms forbid copying its problems, so none are taken from there. Wikipedia text is shown with a link and its CC BY-SA 4.0 licence. Wikidata is CC0. Open Trivia DB questions are CC BY-SA 4.0 and carry a credit wherever they appear. What a library keeps from Wikipedia is the title, the link and Wikidata's one-line description, plus any flashcards you approve.

**Being a polite client.** Searches run only when you press Search, one request at a time. Results are kept for a week (60 at most). If Wikipedia says "too many requests", the app waits as long as it asks. If Wikipedia is unreachable, older saved results are shown and marked.

**Adding content.** Edit a file in `web/app/catalog/subjects/`, then run `npm run catalog`. It refuses missing sources, unknown or circular prerequisites and broken questions. `python tests/catalog/verify_code.py` runs every coding question, and also checks that each wrong option of a fill-in question really fails.

## Run it

**Quickest: the interface only.** Needs [Node.js](https://nodejs.org) 22 or later.

```powershell
npm run dev
```

Open http://localhost:5173.

**The real server.** Needs the [Dart SDK](https://dart.dev/get-dart) 3.12.2 or later. [docs/DEPLOY.md](docs/DEPLOY.md) has the Windows setup.

```powershell
dart pub get
cd memorydecay_server
dart run bin/main.dart
```

Open http://localhost:8082. Press Ctrl+C to stop it.

## Test it

```powershell
npm test                          # 58 unit tests, nothing to install

npm install                       # once, for the browser tests
$env:BROWSER_CHANNEL = "chrome"  # use the Chrome you already have
npm run test:e2e                  # 16 user journeys, on desktop and on mobile
```

To test a running Serverpod server or the live site, set the address first:

```powershell
$env:BASE_URL = "http://localhost:8082"; npm run test:e2e
```

The latest results are in [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md).

## How the code is organised

```
memorydecay_server/              the Serverpod (Dart) server
  lib/server.dart                serves the web app; no endpoints, no database
  config/                        ports for each environment
  web/app/                       THE APP
    index.html, css/, fonts/
    js/core/                     pure logic, no browser code
      config.js                  every tunable number
      memory.js                  the forgetting curve
      model.js                   the personal model: training and scoring
      clock.js                   the only source of "now"
      scheduler.js               ranking, explanations, quiz selection
      analytics.js               accuracy and rebuilt curves
      catalog.js                 searching, filtering and checking the topic catalog
    js/data/                     saving and loading
      schema.js                  validation and repair
      storage.js                 the only file that touches localStorage
      store.js                   the current state and every change to it
      samples.js                 starter concepts and flashcards
      catalog.js                 loads the topic catalog, one subject at a time
      opentdb.js                 Open Trivia DB: queue, cache and errors
      wiki.js                    Wikipedia and Wikidata: queue, cache and errors
      ai-cards.js                the AI prompt and the checks on its reply
    catalog/                     the shared topics (JSON), separate from learner data
    js/ui/                       one file per screen, plus charts, dialogs and the tour
    js/app.js                    startup and navigation
memorydecay_client/              generated by Serverpod; required by its tools, unused here
tests/unit/, tests/e2e/          automated tests
tests/catalog/                   runs the coding questions
scripts/catalog.js               checks the catalog and builds its index
scripts/check-links.js           asks Wikipedia whether every linked article exists
scripts/dev-server.js            small local server for interface work
docs/                            deployment, demo script, judge questions, limitations
```

Data moves in one direction:

```
click → store checks it → core/ calculates → storage saves → screen redraws
```

### Decisions worth knowing

- **The core has no browser code.** The formula can be tested in milliseconds, and it could move to a server or a notebook unchanged.
- **One clock.** Nothing else asks the computer for the time. Demo mode adds simulated days in that one place, so every screen agrees.
- **Demo data has its own storage key.** Demo mode writes to `memorydecay.demo.v1` and real study data stays in `memorydecay.study.v1`. A test checks that the real data is identical, byte for byte, after a demo.
- **The catalog and the learner are separate.** The catalog is read-only files, the same for everyone. Adding a topic copies it into the learner's data, where its half-life starts. A light index loads first, and full topics load one subject at a time, so the catalog can grow.
- **One question per concept per quiz.** Two questions on one concept would lengthen its half-life twice within a minute, which says nothing about long-term memory.
- **Every answer keeps its "before" values.** Recall, half-life and last review time are stored with each attempt. That rebuilds the history chart and is the training data for the model.
- **Plain JavaScript.** No framework, no build step. The files you read are the files the browser runs.

## Research behind it

- Ebbinghaus, H. (1885). *Über das Gedächtnis*. The original forgetting-curve experiments.
- Murre, J. M. J. and Dros, J. (2015). Replication and Analysis of Ebbinghaus' Forgetting Curve. *PLOS ONE*, 10(7), e0120644. https://doi.org/10.1371/journal.pone.0120644
- Settles, B. and Meeder, B. (2016). A Trainable Spaced Repetition Model for Language Learning. *Proceedings of ACL 2016*, 1848–1858. https://doi.org/10.18653/v1/P16-1174 ([code and data](https://github.com/duolingo/halflife-regression))

**What we take from them.** Settles and Meeder use the same `2^(-t/h)` curve and *learn* `h` from millions of practice records. They also show that doubling and halving is the classic Leitner flashcard system written in this notation. MemoryDecay starts from that rule, because a new user has no data, and then learns the numbers from the user's own answers.

**What they warn us about.** In their evaluation the fixed Leitner rule predicted recall *worse* (error 0.235) than always guessing the average (0.175), while the trained model did best (0.128). Murre and Dros found that a single exponential fits a real forgetting curve much worse than richer formulas. So treat the percentages as a sensible way to order revision, not as accurate probabilities.

**We tested it.** On 2.4 million later Duolingo answers, the app's rule had the largest prediction error of everything we compared (Brier score 0.125). Trained models reached 0.085, and always guessing the average gave 0.086. That is why the app now learns. Replaying 5,000 Duolingo learners through the app's own model cut the rule's error by 17% (0.121 to 0.100), though a constant average still scored better (0.084). The code, charts and limits are in [research/](research/README.md).

## More

- [Deploy to Serverpod Cloud](docs/DEPLOY.md)
- [90-second demo script](docs/DEMO_SCRIPT.md)
- [Questions judges may ask](docs/JUDGE_QA.md)
- [Limitations and roadmap](docs/LIMITATIONS.md)
- [Trained model comparison](research/README.md)

Fonts: IBM Plex Sans and STIX Two Text, both under the SIL Open Font License.
