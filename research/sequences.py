"""Save the answer histories of randomly chosen Duolingo learners, in time order.

personal.js replays them through the app's own model. Two separate groups:
one to choose the model's settings, one that is only used for the final test.
"""
import pathlib

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv

DATA = pathlib.Path(__file__).parent / "data"
GROUPS = {"choose": 1500, "test": 5000}
MIN_RECORDS = 20

if __name__ == "__main__":
    columns = ["timestamp", "delta", "user_id", "lexeme_id", "history_seen", "history_correct", "session_seen", "session_correct"]
    t = pyarrow.csv.read_csv(DATA / "learning_traces.csv.gz", convert_options=pyarrow.csv.ConvertOptions(include_columns=columns))
    counts = pc.value_counts(t["user_id"])
    users = np.sort(counts.field("values").to_numpy(zero_copy_only=False)[counts.field("counts").to_numpy() >= MIN_RECORDS].astype(str))
    picked = np.random.default_rng(2026).permutation(users)
    start = 0
    for name, size in GROUPS.items():
        chosen = picked[start:start + size]
        start += size
        x = t.filter(pc.is_in(t["user_id"], pa.array(chosen))).to_pandas()
        x = x.sort_values(["user_id", "timestamp", "lexeme_id"], kind="stable")
        out = x[["timestamp", "delta", "history_correct", "history_seen", "session_correct", "session_seen"]].copy()
        out.insert(0, "learner", x.user_id.factorize()[0])
        out.to_csv(DATA / f"{name}.csv", index=False)
        print(f"{name}: {size:,} of {len(users):,} learners with at least {MIN_RECORDS} records, {len(out):,} records")
