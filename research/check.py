"""Checks for compare.py: the rule matches the app, the training maths is right,
and the published numbers of the 2016 paper come out again. Run: python check.py"""
import json
import pathlib
import subprocess

import numpy as np
import pandas as pd
from scipy.optimize import check_grad

import compare

APP = pathlib.Path(__file__).parents[1] / "memorydecay_server/web/app/js/core"

# 1. The Python rule gives the same recall as the app's own code. The data holds
#    only totals, and so does the model that the app starts from.
cases = pd.DataFrame([(t, r, w) for t in (0.01, 1, 3, 40) for r in range(6) for w in range(4)], columns=["days", "right", "wrong"])
script = f"""
import {{ recallProbability }} from {json.dumps((APP / "memory.js").as_uri())};
import {{ modelHalfLife }} from {json.dumps((APP / "model.js").as_uri())};
import {{ LEARNING }} from {json.dumps((APP / "config.js").as_uri())};
const out = {cases.to_numpy().tolist()}.map(([days, right, wrong]) =>
  recallProbability(days, modelHalfLife(LEARNING.startWeights, {{ start: 4, right, wrong }})));
console.log(JSON.stringify(out));"""
app = json.loads(subprocess.run(["node", "--input-type=module", "-e", script], capture_output=True, text=True, check=True).stdout)
ours = compare.curve(cases, compare.halflife(cases, 4, 2, 0.5, 0.5, 365))
assert np.allclose(app, ours), "the rule differs from the app"

# 2. Training: the slopes used by the optimiser match slopes measured by nudging.
captured = {}
real = compare.minimize
def spy(loss, start, **options):
    captured["error"] = check_grad(lambda w: loss(w)[0], lambda w: loss(w)[1], np.asarray(start, float))
    return real(loss, start, **options)
compare.minimize = spy
sample = compare.train.sample(50_000, random_state=0)
for name, fit in {
    "curve": lambda: compare.fit_curve(compare.roots, sample, 0.01, 1e4, [4.0, 0.5, -0.5]),
    "learned start": lambda: compare.fit_curve(compare.roots, sample, 0.01, 1e4, [6.0, 0.5, -0.5, 0.92], learn_top=True),
    "logistic": lambda: compare.fit_logistic(sample),
}.items():
    fit()
    assert captured["error"] < 1e-5, f"{name}: wrong slope ({captured['error']})"

# 3. The paper reports a mean absolute error of 0.235 for the fixed Leitner rule
#    and 0.175 for a constant average, on the same 90/10 split.
test, actual = compare.test, compare.test.k / compare.test.n
leitner = compare.curve(test, compare.halflife(test, 1, 2, 0.5, 15 / 1440, 274)).clip(0.0001, 0.9999)
constant = (compare.train.k / compare.train.n).mean()
errors = np.abs(actual - leitner).mean(), np.abs(actual - constant).mean()
assert abs(errors[0] - 0.235) < 0.001 and abs(errors[1] - 0.175) < 0.001, errors
print(f"All checks passed. Paper numbers again: Leitner {errors[0]:.3f}, constant {errors[1]:.3f}")
