# Does a trained model predict recall better than the app's rule?

**Yes, clearly. But a plain average also beats the rule, and the trained models beat that average only slightly.**

The website doesn't load anything from this folder. The first part compares the app's original fixed rule with trained models. It is why the app now has [a model that learns from each person](#the-model-in-the-app).

![Prediction error of each model](results/prediction_error.png)

| Predictor | Brier score (lower is better) | AUC (higher is better) |
| --- | --- | --- |
| App's rule: 4 days, ×2 or ×0.5 | 0.125 | 0.544 |
| No model: always say 100% | 0.095 | 0.500 |
| App's rule with trained numbers | 0.094 | 0.534 |
| Trained half-life regression | 0.094 | 0.555 |
| No model: always say the average (90%) | 0.086 | 0.500 |
| Half-life regression with a trained starting level | 0.086 | 0.534 |
| Trained logistic regression | 0.085 | 0.589 |
| Trained boosted trees | **0.085** | **0.597** |

- **Brier score:** the average squared gap between the predicted chance and what happened (1 for correct, 0 for missed).
- **AUC:** how often a correct answer had been given a higher chance than a missed one. 0.5 is a coin flip.

## What we learned

1. **The rule's percentages are poor on this data.** Boosted trees cut its error by 32%.
2. **Training only the rule's three numbers cuts its error by 25%.** The formula stays the same.
3. **Most of the gain comes from getting the overall level right.** Boosted trees are only 1.6% better than always saying "90%". The difference is small but reliable: 95% interval 0.0010 to 0.0018.
4. **The curve starts too high.** It says 100% right after practice, but these learners were right about 92% of the time even within an hour. Letting the curve start lower (it chose 91%) removes most of the remaining error.
5. **The rule still ranks a little better than chance** (AUC 0.544), and MemoryDecay uses it mainly to put topics in order. The best trained model ranks better (0.597), but not by much.

![Predicted and actual recall by time since practice](results/recall_by_gap.png)

After more than two months, the rule expects 40% correct. The learners got 88%.

## How it was done

- **Data:** 12.9 million practice records from 115,222 Duolingo learners, collected over two weeks in 2013 and published with Settles and Meeder (2016).
- **What a model may see:** days since the last practice, earlier correct answers and earlier misses. Nothing about the answer it has to predict.
- **Fair test:** models are trained on the first 90% of the records and scored on the last 10%, which came later: 2.4 million answers from 26,028 learners.
- **Uncertainty:** intervals come from resampling whole learners 1,000 times, because answers from one person are related.
- **Other views:** the rule also came last for gaps of a day or more, for words with at most 3 earlier answers, and for learners who never appeared in training.
- **Checks:** `check.py` confirms that the Python rule matches the app's JavaScript, that the training maths is right, and that the paper's own numbers come out again (0.235 for its fixed rule and 0.174 here against 0.175 for the average).
- **Added later:** the version with a trained starting level was added after I saw the first results, to test an explanation. Treat it as a lead, not a planned comparison.

## The model in the app

The app starts from the fixed rule and learns three numbers from each learner's own answers. `personal.js` tests it by replaying 5,000 Duolingo learners through the app's own `model.js`. It always predicts the next session from earlier sessions only.

Brier score, lower is better:

| Earlier practice records | Fixed rule | App's model | Constant 90% | Learner's own average so far |
| --- | --- | --- | --- | --- |
| None (first session) | 0.161 | 0.163 | 0.092 | 0.250 |
| 1 to 19 | 0.135 | 0.109 | 0.087 | 0.094 |
| 20 to 49 | 0.120 | 0.093 | 0.084 | 0.085 |
| 50 to 149 | 0.112 | 0.087 | 0.082 | 0.081 |
| 150 or more | 0.106 | 0.085 | 0.082 | 0.080 |
| **All** | **0.121** | **0.100** | **0.084** | **0.104** |

- **Learning helps.** The error is 17% lower than the rule's (95% interval of the gain: 0.0195 to 0.0226), and 78% of learners got better predictions.
- **It doesn't beat a constant.** Always saying 90% still scores better here. But a constant can't put topics in order, and a new app doesn't know its average.
- **Settings:** the slip chance (8%) and how far the weights may drift were chosen on a few hundred other learners. A looser setting scored slightly better there (0.100 against 0.103). I kept the tighter one, so that one answer doesn't swing every estimate.
- **Who is included:** learners with at least 20 records, and their first 400 records.

## Why Brier score and not the paper's measure

The paper reports mean absolute error (MAE). On this data, always predicting 100% gets an MAE of 0.104, better than every trained model here and better than the 0.128 the paper reports for its own model. A measure that rewards "nobody ever forgets" is a bad guide for a revision app. The Brier score rewards honest chances.

## Limits

- **Different learning.** These are words in short language exercises, where 90% of answers are correct. MemoryDecay asks about concepts. The numbers may not carry over, so they are not copied into the app.
- **The rule had to be translated.** Duolingo gives total correct and missed answers, not their order. The test applies the rule to every earlier answer. In the app, only one answer per quiz counts.
- **Not a random sample of memory.** We only see words that people came back to practise.
- **Better prediction isn't better learning.** Showing that would need a study with learners.

## Run it

Needs Python 3.12 or later, Node.js 22 or later, about 1.5 GB of free disk space and 8 GB of memory. In Windows PowerShell:

```powershell
cd research
pip install -r requirements.txt
python prepare.py    # downloads 361 MB from Duolingo and checks it
python check.py
python compare.py    # one to two minutes
python charts.py
python sequences.py  # picks the learners to replay
node personal.js     # tests the app's own model
```

The data isn't included in this repository. If you use it, cite the paper:

Settles, B. and Meeder, B. (2016). A Trainable Spaced Repetition Model for Language Learning. *Proceedings of ACL 2016*, 1848–1858. https://doi.org/10.18653/v1/P16-1174
