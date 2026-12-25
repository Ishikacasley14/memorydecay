# 90-second demo

**Before you start:** open the site a minute early, choose **Try demo mode**, then **Reset demo**. The numbers below are what the app shows straight after a reset.

| Time | Do | Say |
| --- | --- | --- |
| 0:00 | Dashboard, demo mode | "Study planners ask when your exam is. MemoryDecay asks what you've already forgotten." |
| 0:10 | Point to 65% and the ruler | "Every concept sits on this scale by estimated recall. Left of the 70% line, it's due. Right now that's 6 of 12." |
| 0:22 | Point to **One answer, two futures** | "Take p-values, with a memory half-life of 4 days. The model predicts both futures. If I answer correctly, it goes to 11 days. If I miss, it drops to 1.6. Two days later that's 89% against 42%, and a miss puts it 5th in the review list instead of 11th." |
| 0:42 | **Now answer it for real in the demo**, pick a wrong answer, **Check answer** | "I'll get it wrong on purpose. It explains the answer, then shows what changed: 4 days down to 1.6. The model has just trained on that answer." |
| 0:58 | **Dashboard**, then **+2 days** | "Now I move simulated time forward two days. P-values is back in the queue at 42%, and it tells me why." |
| 1:12 | Click **P-values** | "Here's the curve: fading, the review, then fading faster. The dashed line is where it asks me to review." |
| 1:22 | Scroll to **What the model has learned about you** | "It starts as a simple rule and learns from every answer, right here in the browser. Replayed on 5,000 real Duolingo learners, that cut prediction error by 17%. MemoryDecay: study what you are about to forget." |

**If you have 40 more seconds, show Explore:**

| Do | Say |
| --- | --- |
| **Explore**, type "softmax", open it | "110 concepts in 10 subjects. Each has prerequisites and a source." |
| **Add and take the quiz**, answer both questions | "The first answer sets the memory estimate. The second is a coding question for practice." |
| **See summary**, then **Back to Softmax** | "From discovery to a scheduled review, in one flow." |

**If a judge opens the link alone:** the dashboard offers **Take the tour**, six steps that tell this same story with their own answer. It disappears once they have answered a question in their own study data, and it is always available in demo mode.

**If a judge wants to try:** let them answer a question and press **+2 days** or **+7 days**. **Reset demo** undoes everything, and real study data is never touched.

**If the internet fails:** run `npm run dev` beforehand and present from http://localhost:5173.

P-values question 1: the correct answer begins "If the null hypothesis were true…". Question 2: the correct answer is 1.
