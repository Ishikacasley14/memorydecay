// Replays real Duolingo learners through the app's own model file.
// For each learner it goes through time: predict the next answers, look at what
// happened, train, go on. Nothing is ever predicted from later data.
//
//   python3 sequences.py && node personal.js

import fs from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { train, modelHalfLife, chanceCorrect } from '../memorydecay_server/web/app/js/core/model.js';
import { MODEL, LEARNING } from '../memorydecay_server/web/app/js/core/config.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const MOST = 400; // records replayed per learner, to keep this to about a minute
const STAGES = [[0, 0, 'first session'], [1, 19, '1 to 19'], [20, 49, '20 to 49'], [50, 149, '50 to 149'], [150, Infinity, '150 or more']];
const NAMES = ['rule', 'model', 'average', 'own'];

function readLearners(file) {
  const learners = [];
  for (const line of fs.readFileSync(file, 'utf8').trim().split('\n').slice(1)) {
    const [id, time, seconds, right, seen, k, n] = line.split(',').map(Number);
    (learners[id] ??= []).push({
      time, k, n, start: MODEL.initialHalfLifeDays, right, wrong: seen - right, days: seconds / 86400, score: k / n,
    });
  }
  return learners;
}

/** Squared error totals for one learner, per stage: [answers, rule, model, average, own]. */
function replay(records, average) {
  const totals = STAGES.map(() => [0, 0, 0, 0, 0]);
  const known = [];
  let weights = LEARNING.startWeights;
  let correct = 0;
  let answers = 0;
  for (let i = 0; i < Math.min(records.length, MOST);) {
    let end = i;
    while (end < records.length && records[end].time === records[i].time) end++; // one session
    const stage = totals[STAGES.findIndex(([low, high]) => known.length >= low && known.length <= high)];
    const own = (correct + 1) / (answers + 2);
    const session = records.slice(i, end);
    for (const e of session) {
      const guesses = [2 ** (-e.days / modelHalfLife(LEARNING.startWeights, e)), chanceCorrect(weights, e), average, own];
      stage[0] += e.n;
      guesses.forEach((p, j) => { stage[j + 1] += e.k * (1 - p) ** 2 + (e.n - e.k) * p * p; });
    }
    for (const e of session) { correct += e.k; answers += e.n; }
    known.push(...session);
    weights = train(known, weights);
    i = end;
  }
  return totals;
}

if (!isMainThread) {
  parentPort.postMessage(workerData.learners.map((r) => replay(r, workerData.average)));
} else {
  const choose = readLearners(`${HERE}data/choose.csv`).flat();
  const average = choose.reduce((s, e) => s + e.k, 0) / choose.reduce((s, e) => s + e.n, 0);
  const learners = readLearners(`${HERE}data/test.csv`);
  const parts = await Promise.all([0, 1, 2, 3].map((w) => new Promise((resolve, reject) => {
    const mine = learners.filter((_, i) => i % 4 === w);
    new Worker(new URL(import.meta.url), { workerData: { learners: mine, average } }).on('message', resolve).on('error', reject);
  })));
  const each = parts.flat();
  const add = (rows) => rows.reduce((sum, r) => sum.map((x, i) => x + r[i]), [0, 0, 0, 0, 0]);
  const score = ([n, ...errors]) => ({ answers: n, ...Object.fromEntries(NAMES.map((name, i) => [name, +(errors[i] / n).toFixed(4)])) });
  const perLearner = each.map(add);
  const helped = perLearner.filter(([, rule, model]) => model < rule).length / each.length;
  // Resample whole learners to see how much the gain depends on who was picked.
  let seed = 1;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const gains = Array.from({ length: 1000 }, () => {
    const s = add(Array.from(perLearner, () => perLearner[Math.floor(random() * perLearner.length)]));
    return (s[1] - s[2]) / s[0];
  }).sort((a, b) => a - b);
  const results = {
    learners: each.length, spread: LEARNING.spread, slip: LEARNING.slip, average: +average.toFixed(4),
    all: score(add(perLearner)),
    gain_over_rule_95: [gains[25], gains[974]].map((x) => +x.toFixed(4)),
    share_of_learners_better_than_rule: +helped.toFixed(3),
    by_earlier_records: Object.fromEntries(STAGES.map(([, , name], i) => [name, score(add(each.map((t) => t[i])))])),
  };
  fs.writeFileSync(`${HERE}results/personal.json`, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 1));
}
