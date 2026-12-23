# Limitations and roadmap

## Current limitations

**The model**
- The rules are heuristics. They haven't been fitted to data or tested with learners, and there are no accuracy figures or user-study results.
- One exponential curve is a simplification. Published fits to a real forgetting curve do better with richer formulas (Murre and Dros, 2015).
- Everyone starts from the same half-life, and all concepts are treated as equally difficult.
- A correct answer always doubles the half-life, even minutes after the last review. Repeated quizzes on one day therefore overstate memory.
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
- There are no reminders. The student has to open the app.
- Search words typed into the Wikipedia box go to Wikipedia. Study data doesn't.
- The app needs a connection to load. It has no offline mode.
- Automated browser tests use Chromium only. Safari and Firefox haven't been tested.

## Next steps, in order

1. **Reward spacing.** Scale the half-life increase by how much had been forgotten, so that reviewing too early earns less.
2. **Train a model.** Fit half-life regression to stored attempts, with features such as past correct and missed counts. Public data from the Duolingo paper can be used until there is enough of our own.
3. **Test it honestly.** Hold out later attempts, and compare Brier scores for the trained model, the current rule and a constant average. Ship the model only if it wins.
4. **Accounts and sync.** Add Serverpod endpoints and a database, with consent before any study data leaves the device.
5. **Built-in question generation.** Call a language model from the server, so nobody has to copy and paste. That needs an API key and a spending limit. The source check and the review step stay.
