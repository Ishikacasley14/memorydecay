"""Compare MemoryDecay's double-or-halve rule with simple baselines and trained models.

Every model sees only what was known before a practice session: days since the
last practice, and earlier correct and missed answers. It predicts the chance of
a correct answer. Models are trained on the first 90% of the records and scored
on the last 10%, which happened later.
"""
import json
import pathlib

import lightgbm
import numpy as np
import pandas as pd
from scipy.optimize import minimize
from sklearn.metrics import roc_auc_score

HERE = pathlib.Path(__file__).parent
LN2 = np.log(2)
rng = np.random.default_rng(0)

data = pd.read_parquet(HERE / "data/practice.parquet")
split = int(0.9 * len(data))
train, test = data[:split], data[split:]


# ---- models that use the forgetting curve R = 2^(-t / h)

def halflife(d, start, up, down, low, high):
    """h starts at `start` days and is multiplied by up or down after each answer."""
    log_h = np.log2(start) + d.right.to_numpy() * np.log2(up) + d.wrong.to_numpy() * np.log2(down)
    return 2 ** np.clip(log_h, np.log2(low), np.log2(high))


def curve(d, h):
    return 2 ** (-d.days.to_numpy() / h)


def fit_curve(features, d, low, high, start, learn_top=False):
    """Find weights so that log2(h) = features @ weights gives the lowest Brier score.

    With learn_top, the curve is R = top * 2^(-t / h) and `top` is learned as well.
    It is the last number in the result. Without it, recall starts at 100%.
    """
    X, t = features(d), d.days.to_numpy()
    k, n = d.k.to_numpy(), d.n.to_numpy()
    lo, hi = np.log2(low), np.log2(high)

    def loss(w):
        top, z = (w[-1], X @ w[:-1]) if learn_top else (1, X @ w)
        inside = (z > lo) & (z < hi)
        x = t / 2 ** np.clip(z, lo, hi)
        fall = 2 ** -x
        p = top * fall
        value = (k * (1 - p) ** 2 + (n - k) * p ** 2).sum() / n.sum()
        dp = 2 * (n * p - k)                       # change in loss for a change in p
        dz = dp * p * x * LN2 ** 2 * inside        # and in log2(h)
        slope = X.T @ dz
        return value, (np.r_[slope, dp @ fall] if learn_top else slope) / n.sum()

    bounds = [(None, None)] * X.shape[1] + ([(0.5, 1)] if learn_top else [])
    best = minimize(loss, start, jac=True, bounds=bounds, method="L-BFGS-B", options={"maxiter": 200})
    return best.x, best.success


counts = lambda d: np.column_stack([np.ones(len(d)), d.right, d.wrong]).astype(float)
roots = lambda d: np.column_stack([np.ones(len(d)), np.sqrt(1 + d.right), np.sqrt(1 + d.wrong)])
facts = lambda d: np.column_stack([np.ones(len(d)), np.log1p(d.days * 24), np.log1p(d.right), np.log1p(d.wrong)])


def fit_logistic(d):
    X, k, n = facts(d), d.k.to_numpy(), d.n.to_numpy()

    def loss(w):
        z = X @ w
        value = (n * np.logaddexp(0, z) - k * z).sum() / n.sum()
        return value, X.T @ (n / (1 + np.exp(-z)) - k) / n.sum()

    best = minimize(loss, np.zeros(X.shape[1]), jac=True, method="L-BFGS-B")
    return best.x, best.success


def fit_trees(d):
    X, y = d[["days", "right", "wrong"]].to_numpy(), (d.k / d.n).to_numpy()
    cut = int(0.9 * len(d))  # the last part of the training data decides when to stop
    first = lightgbm.Dataset(X[:cut], y[:cut], weight=d.n[:cut].to_numpy())
    last = lightgbm.Dataset(X[cut:], y[cut:], weight=d.n[cut:].to_numpy(), reference=first)
    settings = {"objective": "cross_entropy", "learning_rate": 0.1, "num_leaves": 63, "min_data_in_leaf": 1000,
                "verbosity": -1, "seed": 0, "num_threads": 4, "deterministic": True}
    return lightgbm.train(settings, first, 300, valid_sets=[last], callbacks=[lightgbm.early_stopping(20, verbose=False)])


# ---- scores

def brier(p, d):
    """Mean squared error of the predicted chance over single answers. Lower is better."""
    return float((d.k * (1 - p) ** 2 + (d.n - d.k) * p ** 2).sum() / d.n.sum())


def score(p, d):
    y = np.r_[np.ones(len(d)), np.zeros(len(d))]
    return {
        "brier": brier(p, d),
        "mae": float(np.abs(d.k / d.n - p).mean()),  # the measure in the 2016 paper, per record
        "auc": float(roc_auc_score(y, np.r_[p, p], sample_weight=np.r_[d.k, d.n - d.k])),
        "mean_prediction": float(np.average(p, weights=d.n)),
    }


def difference(p, q, d, repeats=1000):
    """95% interval for Brier(p) - Brier(q), resampling whole learners."""
    each = d.k * ((1 - p) ** 2 - (1 - q) ** 2) + (d.n - d.k) * (p ** 2 - q ** 2)
    by_user = pd.DataFrame({"diff": each, "n": d.n, "user": d.user}).groupby("user").sum().to_numpy()
    draws = [by_user[rng.integers(0, len(by_user), len(by_user))].sum(axis=0) for _ in range(repeats)]
    low, high = np.percentile([a / b for a, b in draws], [2.5, 97.5])
    return [float(low), float(high)]


if __name__ == "__main__":
    average = train.k.sum() / train.n.sum()
    app = dict(start=4, up=2, down=0.5, low=0.5, high=365)  # memorydecay_server/web/app/js/core/config.js
    tuned, ok1 = fit_curve(counts, train, app["low"], app["high"], [2.0, 0.5, -0.5])
    hlr, ok2 = fit_curve(roots, train, 0.01, 10_000, [4.0, 0.5, -0.5])
    lower, ok4 = fit_curve(roots, train, 0.01, 10_000, [6.0, 0.5, -0.5, 0.92], learn_top=True)
    logistic, ok3 = fit_logistic(train)
    trees = fit_trees(train)
    assert ok1 and ok2 and ok3 and ok4, "a model did not finish training"

    models = {
        "App rule (4 days, x2, x0.5)": lambda d: curve(d, halflife(d, **app)),
        "Always 100%": lambda d: np.ones(len(d)),
        "Constant average": lambda d: np.full(len(d), average),
        "Same rule, trained numbers": lambda d: curve(d, 2 ** np.clip(counts(d) @ tuned, np.log2(app["low"]), np.log2(app["high"]))),
        "Half-life regression": lambda d: curve(d, 2 ** np.clip(roots(d) @ hlr, np.log2(0.01), np.log2(10_000))),
        "Half-life regression, learned start": lambda d: lower[-1] * curve(d, 2 ** np.clip(roots(d) @ lower[:-1], np.log2(0.01), np.log2(10_000))),
        "Logistic regression": lambda d: 1 / (1 + np.exp(-(facts(d) @ logistic))),
        "Boosted trees": lambda d: trees.predict(d[["days", "right", "wrong"]].to_numpy()),
    }
    predictions = {name: model(test) for name, model in models.items()}
    rule = predictions["App rule (4 days, x2, x0.5)"]
    known = np.isin(test.user, train.user.unique())
    groups = {
        "all": np.ones(len(test), bool),
        "gap of 1 day or more": (test.days >= 1).to_numpy(),
        "at most 3 earlier answers": (test.right + test.wrong <= 3).to_numpy(),
        "learners not seen in training": ~known,
    }
    result = {
        "records": {"train": len(train), "test": len(test)},
        "answers": {"train": int(train.n.sum()), "test": int(test.n.sum())},
        "learners": {"train": int(train.user.nunique()), "test": int(test.user.nunique())},
        "test_recall": float(test.k.sum() / test.n.sum()),
        "trained_numbers": {
            "same_rule": {"start_days": float(2 ** tuned[0]), "after_correct": float(2 ** tuned[1]), "after_miss": float(2 ** tuned[2])},
            "half_life_regression": hlr.tolist(), "learned_start": lower.tolist(), "logistic": logistic.tolist(), "trees": trees.best_iteration,
        },
        "scores": {name: score(p, test) for name, p in predictions.items()},
        "rule_minus_model": {name: difference(rule, p, test) for name, p in predictions.items() if p is not rule},
        "average_minus_model": {name: difference(predictions["Constant average"], p, test) for name, p in predictions.items() if name != "Constant average"},
        "groups": {
            g: {"answers": int(test.n[m].sum()), "brier": {name: brier(p[m], test[m]) for name, p in predictions.items()}}
            for g, m in groups.items()
        },
    }
    edges = [0, 1 / 24, 1, 2, 4, 7, 14, 30, 60, 500]
    bins = pd.cut(test.days, edges, labels=False)
    table = pd.DataFrame({"n": test.n, "actual": test.k, **{m: p * test.n for m, p in predictions.items()}}).groupby(bins).sum()
    result["by_gap"] = {"edges": edges, "answers": table.n.astype(int).tolist(),
                        **{c: (table[c] / table.n).tolist() for c in table.columns if c != "n"}}
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results/results.json").write_text(json.dumps(result, indent=2) + "\n")
    for name, s in result["scores"].items():
        print(f"{name:40} Brier {s['brier']:.4f}   MAE {s['mae']:.3f}   AUC {s['auc']:.3f}")
