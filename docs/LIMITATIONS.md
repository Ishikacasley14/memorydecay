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
- Questions are written by hand and are multiple choice only.
- There are no reminders. The student has to open the app.
- The app needs a connection to load. It has no offline mode.
- Automated browser tests use Chromium only. Safari and Firefox haven't been tested.

## Next steps, in order

1. **Reward spacing.** Scale the half-life increase by how much had been forgotten, so that reviewing too early earns less.
2. **Train a model.** Fit half-life regression to stored attempts, with features such as past correct and missed counts. Public data from the Duolingo paper can be used until there is enough of our own.
3. **Test it honestly.** Hold out later attempts, and compare Brier scores for the trained model, the current rule and a constant average. Ship the model only if it wins.
4. **Accounts and sync.** Add Serverpod endpoints and a database, with consent before any study data leaves the device.
5. **Question generation.** Use a language model over the student's own notes (RAG), with a review step before a question enters a quiz.
