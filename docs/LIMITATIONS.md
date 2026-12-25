# Limitations and roadmap

## Current limitations

**The model**
- The model hasn't been tested with learners of this app. On Duolingo's public data it beat the fixed rule by 17%, but it was still worse than always guessing the overall average ([research](../research/README.md)).
- It needs answers to learn from. In the first session it is no better than the fixed rule.
- One answer moves the estimates of all concepts, so with very few answers the numbers can swing.
- The curve starts at 100% straight after a review. In that data, learners were right only about 92% of the time even within an hour.
- One exponential curve is a simplification. Published fits to a real forgetting curve do better with richer formulas (Murre and Dros, 2015).
- Hard topics start with a half-life one third shorter, and easy ones with half as much again. Those factors are guesses. The model learns about the learner, not about how difficult each concept is.
- A correct answer lengthens the half-life even minutes after the last review. Repeated quizzes on one day therefore overstate memory.
- A lucky guess counts as recall. Response time and confidence aren't used.
- Concepts are independent: revising one never affects a related one.
- "Days since you last studied it" is whatever the student types.

**The product**
- Data lives in one browser. There are no accounts and no sync, and clearing site data deletes everything.
- Data can be downloaded as JSON, but there is no import screen yet.
- Questions are multiple choice only. Coding questions ask you to read or complete code; the app doesn't run code that you write.
- The catalog was written and checked with Claude, and the coding answers were checked by running them. No subject expert has reviewed it.
- Only 40 of the 110 catalog concepts have a ready quiz, with two questions each.
- Wikipedia topics come without a difficulty or prerequisites, because Wikipedia doesn't provide them. Related topics from Wikidata aren't a learning order.
- AI drafts are checked for a matching quote. That shows where a claim came from, not that the answer is right, so the learner has to read each card.
- Open Trivia DB has categories, not topics, so a study set on a narrow topic may hold general questions. The app says so. Volunteers write the questions, and they come without explanations.
- There are no reminders. The student has to open the app.
- Topics typed into the study set or Wikipedia box go to Wikipedia. Open Trivia DB receives only the category. Study data goes to neither.
- The app needs a connection to load. It has no offline mode.
- Automated browser tests use Chromium only. Safari and Firefox haven't been tested.

## Next steps, in order

1. **Reward spacing.** Scale the half-life increase by how much had been forgotten, so that reviewing too early earns less.
2. **Learn from many learners.** With consent, use everyone's answers to choose better starting weights and to learn how difficult each concept is.
3. **Test it honestly.** Hold out later attempts, and compare Brier scores for the model, the old rule and a constant average on this app's own answers.
4. **Accounts and sync.** Add Serverpod endpoints and a database, with consent before any study data leaves the device.
5. **Built-in question generation.** Call a language model from the server, so nobody has to copy and paste. That needs an API key and a spending limit. The source check and the review step stay.
