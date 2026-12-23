# Questions judges may ask

**Is this machine learning?**
No, not yet. It's a published forgetting-curve formula with fixed update rules. I chose that because a new user has no data to train on. The app records what a model would need: the time, the result, and the recall and half-life before each answer.

**Where does the formula come from?**
Exponential forgetting goes back to Ebbinghaus in 1885. The half-life version, `2^(-t/h)`, is the one Duolingo's researchers used in half-life regression (Settles and Meeder, 2016).

**Why 2 and 0.5?**
They're heuristics. The Duolingo paper shows that they match the classic Leitner flashcard system. They're symmetric and easy to explain, and the app keeps them in one file so they can be changed.

**How accurate is it?**
I haven't measured it, so I can't give a number. In the Duolingo paper, a fixed rule like this predicted recall worse than guessing the average, and a trained model did better than both. That's why I present the output as a priority order, and why training is the next step.

**What would you measure?**
Brier score on answers the model hasn't seen, split by time so that the future never leaks into training. I'd compare it with two baselines: always predicting the average recall rate, and today's fixed rule.

**Why does recall go back to 100% after a wrong answer?**
Because the student has just read the explanation. The clock restarts after both results. The difference is speed: after a miss, the half-life is halved, so the concept comes back sooner.

**Couldn't someone answer again and again to raise their score?**
Partly. A quiz asks each concept only once, but several quizzes in one day would keep doubling the half-life. A better rule would give less credit for a review made too early. That's on the roadmap.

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
Yes, I built it with Claude as a coding assistant. *(Then explain one part in your own words. The update rule in `memory.js` is a good choice: it's about ten lines.)*
