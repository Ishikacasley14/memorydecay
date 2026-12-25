"""Download Duolingo's public practice data, check it, and save the needed columns.

Source: Settles & Meeder (2016), https://github.com/duolingo/halflife-regression
The data is not part of this repository. It is 361 MB and stays in data/.
"""
import hashlib
import pathlib
import urllib.request

import pandas as pd
import pyarrow.csv

URL = "https://s3.amazonaws.com/duolingo-papers/publications/settles.acl16.learning_traces.13m.csv.gz"
SHA256 = "26cf9b33f2e9b2e8aa9a8f262a017b30699ca2f625c56a12ce699d4ea7076873"
DATA = pathlib.Path(__file__).parent / "data"

if __name__ == "__main__":
    DATA.mkdir(exist_ok=True)
    raw = DATA / "learning_traces.csv.gz"
    if not raw.exists():
        print("Downloading 361 MB...")
        part = raw.with_suffix(".part")
        urllib.request.urlretrieve(URL, part)
        part.rename(raw)
    with raw.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != SHA256:
            raise SystemExit("The file is damaged or has changed. Delete it and try again.")
    x = pyarrow.csv.read_csv(raw).to_pandas(self_destruct=True)
    pd.DataFrame({
        "days": x.delta / 86400,                                   # since the last practice of this word
        "right": x.history_correct.astype("int32"),                # earlier correct answers
        "wrong": (x.history_seen - x.history_correct).astype("int32"),
        "k": x.session_correct.astype("int32"),                    # correct answers this time
        "n": x.session_seen.astype("int32"),                       # answers this time
        "user": pd.factorize(x.user_id)[0].astype("int32"),
    }).to_parquet(DATA / "practice.parquet")
    print(f"{len(x):,} practice records from {x.user_id.nunique():,} learners are ready")
