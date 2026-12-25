# Test results

## Study sets

Run on 25 December 2026 on Linux, with Node.js 22 and Chromium, and then on the live site.

| Suite | Result |
| --- | --- |
| Unit tests | **66 of 66 passed** |
| End-to-end, against the development server | **32 of 32 passed** (16 journeys, desktop and mobile, with stand-in answers for outside services) |
| End-to-end, live site, Windows, Chrome, after publishing | **32 of 32 passed** |
| Real Open Trivia DB, from the browser | All six categories returned 50 usable questions, one request each, about 5 seconds apart |

In that real run Wikipedia refused the automated browser with its "too many requests" answer, so the app showed its "can't be reached" note and still built the set. The Wikipedia client itself is unchanged since the live checks below.

After publishing, all 49 files on the live site matched the project. One real set for "recursion" took 2 seconds, with five trivia questions and three Wikipedia articles. None of the questions was about recursion, and the app said so.

## The new design

Run on 25 December 2026. The model and its numbers are unchanged from the section below.

| Suite | Result |
| --- | --- |
| Unit tests (Linux, Node.js 22) | **58 of 58 passed** |
| End-to-end, against the development server, Chromium | **30 of 30 passed** |
| End-to-end, live site, Windows, Chrome, after publishing | **30 of 30 passed** |

All 45 files on the live site matched the project after publishing.

## The version with the personal model

Run on 25 December 2026 on Linux, with Node.js 22 and Chromium (Playwright 1.63).

| Suite | Result |
| --- | --- |
| Unit tests | **58 of 58 passed** |
| End-to-end, against the development server | **30 of 30 passed** (15 journeys, each on desktop 1280 × 800 and mobile 390 × 844) |
| End-to-end on Windows, local Serverpod server, Chrome | **30 of 30 passed** |
| End-to-end, live site, Chrome, after publishing | **30 of 30 passed** |
| `dart analyze` | No issues found |
| Replay of 5,000 Duolingo learners (`research/personal.js`) | Brier score 0.100, against 0.121 for the fixed rule and 0.084 for a constant average |

This version was then published on 25 December 2026. Every file on the live site matched the project.

## The earlier version with the fixed rule

Run on 23 December 2026 on Linux, with Node.js 22, Chromium (Playwright 1.63), Dart 3.14.4 and Serverpod 4.2.0.

| Suite | Result |
| --- | --- |
| Unit tests | **51 of 51 passed** |
| End-to-end, against the local Serverpod server | **28 of 28 passed** (14 journeys, each on desktop 1280 × 800 and mobile 390 × 844) |
| `dart analyze` | No issues found |
| Coding questions (`tests/catalog/verify_code.py`) | **32 of 32 correct**, and every wrong option of the fill-in questions fails its check |
| End-to-end on Windows, local Serverpod server, Chrome | **28 of 28 passed** |
| End-to-end, live site, Chrome, after publishing Explore | **28 of 28 passed** |

**About the first live run, before Explore was added.** Straight after publishing, three checks stopped because the page took more than 10 seconds to load, so they never reached the app. The likely cause is that the Starter plan puts an idle server to sleep. The tests now allow 40 seconds for a page to load.

**About the earlier Windows runs.** Before the local Serverpod run, six browser runs gave 24 of 24 three times and 23 of 24 three times. The failing check counted chart dots before the chart was drawn. That was a mistake in the test and is fixed; the next five runs all passed.

**About Wikipedia.** The browser tests use stand-in answers, so they give the same result every time and don't load Wikimedia's servers. Checks against the real service are listed below under "Live checks".

## Acceptance criteria

| Requirement | Status | Checked by |
| --- | --- | --- |
| R(0) = 1 | Pass | unit |
| R(h) = 0.5 | Pass | unit |
| Recall declines over time | Pass | unit |
| Without any answers, the model equals the double-or-halve rule | Pass | unit |
| A correct answer lengthens the half-life, a miss shortens it | Pass (300 random histories) | unit |
| p-values two days later: about 89% versus 42% | Pass | unit, end-to-end |
| The weaker concept ranks higher | Pass | unit, end-to-end |
| Study history survives a refresh | Pass | unit, end-to-end |
| Demo mode doesn't alter real data | Pass (exact match) | unit, end-to-end |
| Discover a topic, learn, take its quiz, see estimated retention and the next review | Pass | end-to-end |
| Primary flows work on desktop and mobile | Pass in Chromium | end-to-end |
| The deployed URL works without developer credentials | Pass | end-to-end, live site |

## What has not been tested

- Real phones, Safari and Firefox. "Mobile" here means Chromium or Chrome imitating a phone.
- Whether the estimates match how people really remember. That needs a study with learners.

One detail about the server test: the test machine has no IPv6, and Serverpod listens on IPv6 by default. The tests ran the same server code through a small wrapper that listened on IPv4 instead. The wrapper isn't part of the project.

## Live checks

Run on 23 December 2026 in Chrome on Windows, with nothing mocked.

- **Source links:** 109 different Wikipedia articles were checked for the 110 concepts. One no longer existed ("C3 linearization") and now points to "Multiple inheritance". The others exist. A few are broader than the concept that links to them, such as "Stochastic gradient descent" for Adam.
- **Discovery:** searching "simulated annealing" returned 7 articles, and the first opened with its introduction and licence. Adding it showed 100% estimated recall and a next review in 2.1 days.
- **Being polite:** 5 requests in total, all successful, never two at once. Reopening the topic after a reload sent none.
- **Not every article has related topics.** Wikidata listed none of the three relations used at that time for "Simulated annealing". Three more relations were added afterwards, and the article now shows "Example of: Metaheuristic".
- **Live site:** real Wikipedia search, adding a topic and the cache all worked after publishing: 7 requests, all successful, no console errors.
- **AI prompt:** the prompt for Softmax contained the article's introduction. No AI assistant's real reply has been tested.

## Unit tests

```
PASS  the catalog follows its rules, and the index matches the files
PASS  every catalog question is accepted by the study library unchanged
PASS  the checker notices broken catalogs
PASS  search ranks names first, needs every word, and combines with filters
PASS  adding a topic copies it once and leaves the catalog alone
PASS  bookmarks toggle, survive a reload and stay out of demo mode
PASS  data saved before Explore existed still loads without a warning
PASS  editing a card can add, keep and remove code; unsafe links are refused
PASS  a topic combines Wikipedia and Wikidata, one request at a time, then uses the cache
PASS  "too many requests" pauses every request until the server allows them
PASS  offline, slow, broken and empty answers
PASS  an old cached copy is used, and marked, when Wikipedia is unreachable
PASS  AI drafts must quote the source; everything else is refused with a reason
PASS  R(0) = 1 for any half-life
PASS  R(h) = 0.5 for any half-life
PASS  recall strictly declines as time passes and stays in (0, 1]
PASS  a longer half-life means higher recall at the same moment
PASS  clampHalfLife repairs garbage
PASS  the formula rejects impossible inputs
PASS  a clock that moved backwards never yields recall above 1
PASS  daysUntilThreshold is the inverse of the recall formula
PASS  status bands: 70% is stable, just below is due, below 50% is urgent
PASS  clock: the simulated offset moves time, and zero offset is real time
PASS  with no answers the model is the double-or-halve rule
PASS  half-lives stay inside the allowed range
PASS  training finds the lowest cost: no small change to a weight does better
PASS  with enough answers it recovers the weights of a pretend learner
PASS  a learner who remembers well gets longer half-lives, on every concept
PASS  a surprising answer teaches more than an expected one
PASS  a correct answer lengthens the half-life and a miss shortens it, for any history
PASS  examples count only what happened before each answer
PASS  the scorecard never uses the answer it is predicting
PASS  training on a thousand answers is quick
PASS  concepts are ranked by ascending recall
PASS  after one right and one wrong answer, the missed concept ranks higher
PASS  ties at 100% are broken by the shorter half-life
PASS  compareOutcomes does not change the study state
PASS  due quiz: only concepts below 70%, weakest first, one question each
PASS  quiz options keep a link to their original position
PASS  quiz rotates to the card that was asked least recently
PASS  quiz filters: subject, limit and concepts without flashcards
PASS  explanations mention the gap, the half-life and the last result
PASS  summary: average recall, counts, and null when empty
PASS  formatDays reads naturally
PASS  accuracy is null without attempts and exact with them
PASS  the rebuilt curve decays, jumps to 100% at a review, then decays slower
PASS  first run loads valid sample data with no invented attempts
PASS  an answer stores an attempt, updates memory and survives a reload
PASS  demo mode never changes real data
PASS  demo state survives a refresh, and time only moves in demo mode
PASS  unreadable storage falls back to samples and keeps a backup
PASS  damaged records are skipped one by one; bad half-lives are repaired
PASS  data saved by the version without a model still loads, and the model learns from it
PASS  blocked storage still gives a working session and a warning
PASS  subjects and concepts: add, edit, validate
PASS  deleting cascades to everything that depended on the item
PASS  flashcard rules
PASS  invalid answers are rejected and leave no trace
```

## End-to-end tests

```
PASS  desktop  a full adaptive quiz asks the weakest concepts in order
PASS  desktop  after ten answers the model shows its learned values and its score
PASS  desktop  analytics: curve, hover values, forecast and prediction
PASS  desktop  correct and missed answers update memory, show feedback and survive a refresh
PASS  desktop  corrupted saved data is recovered with a clear message
PASS  desktop  dashboard ranks sample concepts weakest first and explains why
PASS  desktop  deleting all data gives a usable empty app
PASS  desktop  demo mode: 89% versus 42%, time travel, reset, and real data untouched
PASS  desktop  explore: Wikipedia search, AI drafts with review, cache and failures
PASS  desktop  explore: discover, learn, quiz, estimate retention and schedule the next review
PASS  desktop  guided tour: both outcomes, start to finish, real data untouched
PASS  desktop  library: add, edit and delete a subject, concept and flashcard
PASS  desktop  no page scrolls sideways, from 320 px to 1440 px wide
PASS  desktop  the quiz works with the keyboard alone
PASS  desktop  the starting half-life is configurable and validated
PASS  mobile   a full adaptive quiz asks the weakest concepts in order
PASS  mobile   after ten answers the model shows its learned values and its score
PASS  mobile   analytics: curve, hover values, forecast and prediction
PASS  mobile   correct and missed answers update memory, show feedback and survive a refresh
PASS  mobile   corrupted saved data is recovered with a clear message
PASS  mobile   dashboard ranks sample concepts weakest first and explains why
PASS  mobile   deleting all data gives a usable empty app
PASS  mobile   demo mode: 89% versus 42%, time travel, reset, and real data untouched
PASS  mobile   explore: Wikipedia search, AI drafts with review, cache and failures
PASS  mobile   explore: discover, learn, quiz, estimate retention and schedule the next review
PASS  mobile   guided tour: both outcomes, start to finish, real data untouched
PASS  mobile   library: add, edit and delete a subject, concept and flashcard
PASS  mobile   no page scrolls sideways, from 320 px to 1440 px wide
PASS  mobile   the quiz works with the keyboard alone
PASS  mobile   the starting half-life is configurable and validated
```
