# Questions judges may ask

**Is this machine learning?**
Yes, a small model. It's half-life regression with three weights: a general shift for this learner, the effect of a correct answer, and the effect of a miss. It trains in the browser on the learner's own answers, and again after each one. I wrote the training in plain JavaScript, in `core/model.js`.

**What does it do for a new user with no data?**
It starts as the double-or-halve rule, because the starting weights are 0, +1 and −1 on a log2 scale. Adding 1 to log2 of the half-life is the same as doubling it. A penalty keeps the weights near that start until there is enough evidence to move them. In statistics that is a prior, and the result is a MAP estimate.

**What happens when I answer one question?**
In the demo, p-values starts at 4 days. After a correct answer it goes to 11 days, more than double, because remembering it after 6 days was surprising. After a miss it goes to 1.6 days. Other concepts move a little too, because the model has learned something about the person.

**Where does the formula come from?**
Exponential forgetting goes back to Ebbinghaus in 1885. The half-life version, `2^(-t/h)`, is the one Duolingo's researchers used in half-life regression (Settles and Meeder, 2016).

**Why start from 2 and 0.5?**
The Duolingo paper shows that they match the classic Leitner flashcard system. They're only the start now. The model changes them.

**How accurate is it?**
I replayed 5,000 real Duolingo learners through the app's own model file, always predicting the next answers from earlier ones. The Brier score, where lower is better, went from 0.121 with the fixed rule to 0.100 with the model, so the error fell by about 17%. It was better than the rule for 78% of the learners. I haven't measured it on this app's own users.

**Is it better than a simple average?**
Not on that data, and I say so. Always guessing Duolingo's overall average of 90% scores 0.084. It can't be used here, though: it gives every topic the same number, so it can't say what to revise first, and a new app doesn't know its own average.

**How many answers does it need?**
In the first session it is no better than the rule. In the Duolingo test, the gain showed within the first 20 practice records and grew with more answers.

**Why not copy a model trained on Duolingo into the app?**
Those are words in short exercises, where 90% of answers are right. Copied in, nothing would ever be due. So I used Duolingo's data to test the method and to choose its settings, and the app learns the weights from its own learner.

**Why not deep learning?**
One student gives tens of answers, not millions. Three weights can be learned from that and explained on one screen. In my larger comparison, boosted trees trained on 11.6 million records were only 1.6% better than the average.

**How did you measure it?**
Brier score on later answers that the models hadn't seen, so the future never leaks into training. I compared the model with the old rule and with simple averages. The learners used for the final test were not used to choose any setting. The code is in the `research` folder.

**Why does recall go back to 100% after a wrong answer?**
Because the student has just read the explanation. The clock restarts after both results. The difference is speed: after a miss, the half-life gets shorter, so the concept comes back sooner.

**Couldn't someone answer again and again to raise their score?**
Partly. A quiz asks each concept only once, and the model's weights learn almost nothing from an answer given minutes after a review. But each correct answer still adds one step to that concept's half-life. A better model would give less credit for a review made too early. That's on the roadmap.

**What about lucky guesses?**
With four choices, a guess is right about a quarter of the time, and the app counts it as recall. Confidence ratings or typed answers would help.

**Why 70%?**
It's a judgement call: review before a concept becomes a coin flip, but not so early that you waste time. It isn't an experimentally derived optimum.

**Why the average for overall retention?**
It's the simplest honest summary: every concept counts equally. It doesn't mean "you'd score 65% in an exam".

**Why does it need a server if everything runs in the browser?**
The server delivers the app at a public address. Study data stays on the student's device, so there's no login and no personal data on our side. Serverpod gives us room to add accounts and sync later.

**Why localStorage and not a database?**
Judges can start immediately, and there's nothing to breach. The cost is that data doesn't follow you to another device, and clearing the browser deletes it. There's a button to download it.

**What if the saved data is damaged?**
The app checks everything it loads. It skips damaged records, keeps the rest, saves a copy of the original and tells the user.

**How do you know demo mode doesn't affect real data?**
It saves to a different place, and only demo mode can shift the clock. An automated test compares the real data before and after a demo and requires an exact match.

**How is this different from Anki?**
Anki is a mature scheduler for individual cards. MemoryDecay works at the level of concepts, and its focus is explanation: it shows why each topic is recommended, and what a right or wrong answer would change.

**Where does the catalog come from?**
The 110 explanations and 80 questions were written for this project with Claude. Each concept links to a Wikipedia article for further reading. No subject expert has reviewed them yet. Every coding question was run by a script to confirm its answer.

**Where do the study set questions come from?**
From Open Trivia DB, a free question bank written by volunteers, and from the app's own catalog. Nothing is saved until the learner chooses it, and each trivia question shows its source and licence. If the service is down, the app uses its own questions and says so.

**How does difficulty change the ranking?**
A hard topic starts with a half-life one third shorter, so its recall drops sooner and it moves up the list. An easy one starts half as long again. Those factors are guesses. After that, only the learner's answers change it.

**Why not import thousands of topics from Wikipedia?**
A big count isn't the same as useful content, and copied text brings licence duties. The catalog stays small and checked, and live search covers everything else.

**How would it scale?**
The app loads a light index first and one subject file when it's needed. With many thousands of topics, I'd move the search to a Serverpod endpoint with a database. The learner's data wouldn't change, because it's already separate.

**How do you stop the AI from inventing flashcards?**
I can't stop it, so I check. Each draft must quote the source, and the app refuses it if that quote isn't in the text. Then the learner approves each card. A real quote can still support a wrong answer, which is why the review step matters.

**Why copy and paste instead of calling an AI directly?**
A key inside a web page can be stolen, and calls cost money. This version is free and works with any assistant. A server-side call is on the roadmap.

**Why does only the first quiz question count?**
Several answers within a minute say little about long-term memory. The others are practice.

**Did you use AI to build it?**
Yes, I built it with Claude as a coding assistant. *(Then explain one part in your own words. `modelHalfLife` and `chanceCorrect` in `model.js` are a good choice: they're the whole prediction in a few lines.)*
