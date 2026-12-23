"""Runs every coding question in the catalog.

"output" questions: the code must print exactly the marked answer.
"complete" questions: the marked answer must pass the check in
code-checks.json, and every other option must fail it.

Needs Python 3 and NumPy. Run: python tests/catalog/verify_code.py
"""
import contextlib
import io
import json
import pathlib
import sys
import warnings

import numpy as np

warnings.filterwarnings("ignore")
np.seterr(all="ignore")
ROOT = pathlib.Path(__file__).resolve().parents[2]
SUBJECTS = ROOT / "memorydecay_server/web/app/catalog/subjects"
CHECKS = json.loads((ROOT / "tests/catalog/code-checks.json").read_text("utf-8"))


def run(code):
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        exec(code, {"__name__": "quiz"})
    return out.getvalue().strip()


def passes(code):
    try:
        run(code)
        return True
    except Exception:
        return False


problems, seen, used = [], 0, set()
for path in sorted(SUBJECTS.glob("*.json")):
    for topic in json.loads(path.read_text("utf-8"))["topics"]:
        for concept in topic["concepts"]:
            for card in concept["quiz"]:
                if "code" not in card:
                    continue
                seen += 1
                right = card["options"][card["answer"]]
                if card["kind"] == "output":
                    got = run(card["code"])
                    if got != right:
                        problems.append(f"{card['id']}: printed {got!r}, answer says {right!r}")
                    continue
                used.add(card["id"])
                for option in card["options"]:
                    filled = card["code"].replace("____", option)
                    ok = passes(filled + "\n" + CHECKS[card["id"]])
                    if ok != (option == right):
                        problems.append(f"{card['id']}: {option!r} {'passes' if ok else 'fails'} the check")

if used != set(CHECKS):
    problems.append(f"checks without a question: {sorted(set(CHECKS) - used)}")
print(f"{seen} coding questions run, {len(problems)} problems")
for p in problems:
    print(" -", p)
sys.exit(1 if problems else 0)
