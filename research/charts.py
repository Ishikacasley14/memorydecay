"""Draw the two charts from results/results.json. Run compare.py first."""
import json
import pathlib

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt

HERE = pathlib.Path(__file__).parent
r = json.loads((HERE / "results/results.json").read_text())
INK, SOFT, RULE, PAPER = "#25222b", "#5d5766", "#ddd4c4", "#fffdf8"
PURPLE, SIENNA, GREY = "#6b4f9e", "#b8622a", "#a39cab"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 12, "text.color": INK, "axes.labelcolor": SOFT,
                     "xtick.color": SOFT, "ytick.color": INK, "figure.facecolor": PAPER, "axes.facecolor": PAPER,
                     "axes.edgecolor": RULE, "savefig.dpi": 160})
RULE_NAME = "App rule (4 days, x2, x0.5)"


def frame(size, title, subtitle, **margins):
    fig, ax = plt.subplots(figsize=size)
    fig.subplots_adjust(**margins)
    fig.text(0.03, 0.945, title, fontsize=17, fontweight="bold", va="top")
    fig.text(0.03, 0.865, subtitle, fontsize=11.5, color=SOFT, va="top", linespacing=1.4)
    ax.spines[["top", "right", "left"]].set_visible(False)
    ax.tick_params(length=0)
    return fig, ax


# ---- 1. prediction error of every model
names = {
    RULE_NAME: "App's rule: 4 days, \u00d72 or \u00d70.5", "Always 100%": "No model: always say 100%",
    "Same rule, trained numbers": "App's rule with trained numbers", "Half-life regression": "Trained half-life regression",
    "Constant average": "No model: always say the average", "Half-life regression, learned start": "Half-life regression, trained start",
    "Logistic regression": "Trained logistic regression", "Boosted trees": "Trained boosted trees",
}
trained = {"Same rule, trained numbers", "Half-life regression", "Half-life regression, learned start", "Logistic regression", "Boosted trees"}
rows = sorted(names, key=lambda m: r["scores"][m]["brier"])
answers = r["answers"]["test"] / 1e6
fig, ax = frame((9.5, 6), "The app's rule has the largest prediction error",
                f"Brier score on {answers:.1f} million later answers from Duolingo learners. Shorter is better.",
                left=0.355, right=0.93, top=0.79, bottom=0.12)
for y, m in enumerate(rows):
    value = r["scores"][m]["brier"]
    ax.barh(y, value, height=0.62, color=SIENNA if m == RULE_NAME else PURPLE if m in trained else GREY)
    ax.text(value + 0.0015, y, f"{value:.3f}", va="center", fontweight="bold" if m == RULE_NAME else "normal")
ax.set_yticks(range(len(rows)), [names[m] for m in rows])
ax.set_xticks([])
ax.spines["bottom"].set_visible(False)
for x, colour, label in ((0.355, SIENNA, "App's rule"), (0.50, PURPLE, "Trained on Duolingo data"), (0.755, GREY, "No model")):
    fig.text(x, 0.055, "\u25a0", color=colour, fontsize=13)
    fig.text(x + 0.022, 0.057, label, fontsize=11, color=SOFT)
fig.savefig(HERE / "results/prediction_error.png")

# ---- 2. why: predicted and actual recall against the gap
g = r["by_gap"]
labels = ["under\n1 hour", "1 to 24\nhours", "1 to 2\ndays", "2 to 4\ndays", "4 to 7\ndays", "1 to 2\nweeks", "2 to 4\nweeks", "1 to 2\nmonths", "over 2\nmonths"]
fig, ax = frame((9.5, 6), "These learners forgot far less than the rule expects",
                "Share of answers that were correct, by time since the word was last practised.",
                left=0.075, right=0.77, top=0.80, bottom=0.14)
x = range(len(labels))
actual, rule, trees = ([100 * v for v in g[k]] for k in ("actual", RULE_NAME, "Boosted trees"))
ax.plot(x, trees, color=PURPLE, lw=2, ls=(0, (4, 2)), zorder=3)
ax.plot(x, rule, color=SIENNA, lw=2, marker="o", ms=7, mec=PAPER, mew=1.5, zorder=3)
ax.plot(x, actual, color=INK, ls="", marker="D", ms=7, mec=PAPER, mew=1.5, zorder=4)
ax.set_ylim(0, 104)
ax.set_yticks(range(0, 101, 25), [f"{v}%" for v in range(0, 101, 25)], color=SOFT)
ax.set_xticks(x, labels, fontsize=10)
ax.grid(axis="y", color="#e9e1d3", lw=1)
ax.set_axisbelow(True)
end = len(labels) - 1 + 0.25
ax.text(end, actual[-1] + 5, f"What happened: {actual[-1]:.0f}%", color=INK, va="center", fontweight="bold", clip_on=False)
ax.text(end, trees[-1] - 5, f"Boosted trees: {trees[-1]:.0f}%", color=PURPLE, va="center", clip_on=False)
ax.text(end, rule[-1], f"App's rule: {rule[-1]:.0f}%", color=SIENNA, va="center", fontweight="bold", clip_on=False)
fig.savefig(HERE / "results/recall_by_gap.png")
