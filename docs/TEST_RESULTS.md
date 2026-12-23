# Test results

Run on 23 December 2026 on Linux, with Node.js 22, Chromium (Playwright 1.63), Dart 3.14.4 and Serverpod 4.2.0.

| Suite | Result |
| --- | --- |
| Unit tests | **38 of 38 passed** |
| End-to-end, against the local Serverpod server | **24 of 24 passed** (12 journeys, each on desktop 1280 × 800 and mobile 390 × 844) |
| `dart analyze` | No issues found |
| End-to-end on Windows, local Serverpod server, Chrome | **24 of 24 passed** |
| End-to-end, live site, Chrome | **24 of 24 passed** on the second run; 21 of 24 on the first |

**About the first live run.** Straight after publishing, three checks stopped because the page took more than 10 seconds to load, so they never reached the app. The likely cause is that the Starter plan puts an idle server to sleep. The tests now allow 40 seconds for a page to load.

**About the earlier Windows runs.** Before the local Serverpod run, six browser runs gave 24 of 24 three times and 23 of 24 three times. The failing check counted chart dots before the chart was drawn. That was a mistake in the test and is fixed; the next five runs all passed.

## Acceptance criteria

| Requirement | Status | Checked by |
| --- | --- | --- |
| R(0) = 1 | Pass | unit |
| R(h) = 0.5 | Pass | unit |
| Recall declines over time | Pass | unit |
| h = 4 becomes 8 after a correct answer, 2 after a miss | Pass | unit, end-to-end |
| Two days later: about 84% versus 50% | Pass (84.09% and 50%) | unit, end-to-end |
| The weaker concept ranks higher | Pass | unit, end-to-end |
| Study history survives a refresh | Pass | unit, end-to-end |
| Demo mode doesn't alter real data | Pass (exact match) | unit, end-to-end |
| Primary flows work on desktop and mobile | Pass in Chromium | end-to-end |
| The deployed URL works without developer credentials | Pass | end-to-end, live site |

## What has not been tested

- Real phones, Safari and Firefox. "Mobile" here means Chromium or Chrome imitating a phone.
- Whether the estimates match how people really remember. That needs a study with learners.

One detail about the server test: the test machine has no IPv6, and Serverpod listens on IPv6 by default. The tests ran the same server code through a small wrapper that listened on IPv4 instead. The wrapper isn't part of the project.

## Unit tests

```
PASS  R(0) = 1 for any half-life
PASS  R(h) = 0.5 for any half-life
PASS  recall strictly declines as time passes and stays in (0, 1]
PASS  a longer half-life means higher recall at the same moment
PASS  h = 4: correct review gives 8, missed review gives 2
PASS  two days after those reviews: about 84% versus exactly 50%
PASS  both outcomes restart the review clock, and the input is not mutated
PASS  half-life never leaves its allowed range
PASS  clampHalfLife repairs garbage
PASS  the formula rejects impossible inputs
PASS  a clock that moved backwards never yields recall above 1
PASS  daysUntilThreshold is the inverse of the recall formula
PASS  status bands: 70% is stable, just below is due, below 50% is urgent
PASS  clock: the simulated offset moves time, and zero offset is real time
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
PASS  blocked storage still gives a working session and a warning
PASS  subjects and concepts: add, edit, validate
PASS  deleting cascades to everything that depended on the item
PASS  flashcard rules
PASS  invalid answers are rejected and leave no trace
```

## End-to-end tests

```
PASS  desktop  a full adaptive quiz asks the weakest concepts in order
PASS  desktop  analytics: curve, hover values, forecast and prediction
PASS  desktop  correct and missed answers update memory, show feedback and survive a refresh
PASS  desktop  corrupted saved data is recovered with a clear message
PASS  desktop  dashboard ranks sample concepts weakest first and explains why
PASS  desktop  deleting all data gives a usable empty app
PASS  desktop  demo mode: 84% versus 50%, time travel, reset, and real data untouched
PASS  desktop  guided tour: both outcomes, start to finish, real data untouched
PASS  desktop  library: add, edit and delete a subject, concept and flashcard
PASS  desktop  no page scrolls sideways, from 320 px to 1440 px wide
PASS  desktop  the quiz works with the keyboard alone
PASS  desktop  the starting half-life is configurable and validated
PASS  mobile   a full adaptive quiz asks the weakest concepts in order
PASS  mobile   analytics: curve, hover values, forecast and prediction
PASS  mobile   correct and missed answers update memory, show feedback and survive a refresh
PASS  mobile   corrupted saved data is recovered with a clear message
PASS  mobile   dashboard ranks sample concepts weakest first and explains why
PASS  mobile   deleting all data gives a usable empty app
PASS  mobile   demo mode: 84% versus 50%, time travel, reset, and real data untouched
PASS  mobile   guided tour: both outcomes, start to finish, real data untouched
PASS  mobile   library: add, edit and delete a subject, concept and flashcard
PASS  mobile   no page scrolls sideways, from 320 px to 1440 px wide
PASS  mobile   the quiz works with the keyboard alone
PASS  mobile   the starting half-life is configurable and validated
```
