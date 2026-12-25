// Starter content, so a first-time visitor has something to study at once.
// The "days ago" and half-life values are invented to show a realistic mix of
// strong and fading concepts. There are deliberately no fake quiz attempts:
// accuracy and history stay empty until someone really answers a question.

import { DAY_MS } from '../core/config.js';
import { emptyState } from './schema.js';

// Each card: [question, [correct answer, ...wrong answers], explanation]
const CONTENT = [
  {
    id: 'python', name: 'Python',
    concepts: [
      {
        id: 'comprehensions', name: 'List comprehensions', daysAgo: 1, halfLife: 16,
        note: 'Build a list from an iterable in a single expression.',
        cards: [
          ['What does [x * 2 for x in range(3)] produce?', ['[0, 2, 4]', '[2, 4, 6]', '[0, 1, 2, 0, 1, 2]', 'A generator object'],
            'range(3) yields 0, 1 and 2. Each value is doubled, giving [0, 2, 4]. Square brackets build a list right away.'],
          ['Which comprehension keeps only the even numbers in nums?', ['[n for n in nums if n % 2 == 0]', '[if n % 2 == 0 for n in nums]', '[n if n % 2 == 0 for n in nums]', '[n in nums if n % 2 == 0]'],
            'A filtering condition goes at the end, after the for clause. An if before the for needs an else, because it chooses a value instead of filtering.'],
        ],
      },
      {
        id: 'mutable-defaults', name: 'Mutable default arguments', daysAgo: 5, halfLife: 4,
        note: 'Default values are created once, when the function is defined.',
        cards: [
          ['With def add(x, items=[]): items.append(x); return items, what does the second call return after add(1) and then add(2)?', ['[1, 2]', '[2]', '[1]', 'It raises a TypeError'],
            'The default list is created once, when def runs, and every call without its own list shares it. The 1 is still there on the second call.'],
          ['What is the usual safe replacement for def f(items=[])?', ['Default to None and create a list inside the function', 'Default to list() instead of []', 'Declare items as global', 'Default to an empty string'],
            'list() in the signature is also evaluated only once. Using None and then items = [] inside the body makes a new list on every call.'],
        ],
      },
      {
        id: 'generators', name: 'Generators and yield', daysAgo: 3, halfLife: 4,
        note: 'Produce values one at a time, only when asked.',
        cards: [
          ['What happens when you call a function that contains yield?', ['It returns a generator without running the body yet', 'It runs to the end and returns a list', 'It runs until the first yield and returns that value', 'It raises StopIteration'],
            'Calling it only creates a generator object. The body starts running when you ask for the first value, for example with next() or a for loop.'],
          ['Why use a generator to read a very large file?', ['It handles one item at a time, so memory use stays low', 'It loads the whole file faster', 'It lets you jump to any line by index', 'It compresses the file'],
            'A generator keeps only the current item in memory. The trade-off is that you move forward once: no indexing and no second pass.'],
        ],
      },
      {
        id: 'decorators', name: 'Decorators', daysAgo: 6, halfLife: 2,
        note: 'Wrap a function to add behaviour without editing it.',
        cards: [
          ['Writing @timer above def train(): is the same as which line after the definition?', ['train = timer(train)', 'timer = train(timer)', 'train = timer(train())', 'timer(train)()'],
            'A decorator receives the function itself, not the result of calling it. The name is then rebound to whatever the decorator returns.'],
          ['What does functools.wraps do inside a decorator?', ['Copies details such as the name and docstring to the wrapper', 'Makes the wrapped function run faster', 'Caches the return value', 'Checks the argument types'],
            'Without it, the decorated function reports the name and docstring of the inner wrapper, which makes debugging and documentation confusing.'],
        ],
      },
      {
        id: 'dict-lookup', name: 'Dictionary lookups', daysAgo: 2, halfLife: 8,
        note: 'Hash tables give fast access by key.',
        cards: [
          ['What is the average time to look up a key in a dict with n items?', ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
            'A dict hashes the key to find its slot directly, so the average time does not grow with size. Many hash collisions can make it slower.'],
          ['Which object can be used as a dictionary key?', ['(1, 2)', '[1, 2]', '{1, 2}', '{"a": 1}'],
            'Keys must be hashable. A tuple of numbers is; lists, sets and dicts can change, so Python does not let you hash them.'],
        ],
      },
      {
        id: 'copying', name: 'Shallow and deep copies', daysAgo: 4, halfLife: 8,
        note: 'A shallow copy shares its nested objects.',
        cards: [
          ['a = [[1], [2]]; b = a.copy(); b[0].append(9). What is a now?', ['[[1, 9], [2]]', '[[1], [2]]', '[[1], [2], 9]', '[[9], [2]]'],
            'list.copy() is shallow. The outer list is new, but both lists point to the same inner lists, so the change shows up in both.'],
          ['Which call makes fully independent copies of nested lists?', ['copy.deepcopy(a)', 'a[:]', 'list(a)', 'a.copy()'],
            'The other three all copy only the outer list. deepcopy also copies the objects inside, level by level.'],
        ],
      },
    ],
  },
  {
    id: 'data-science', name: 'Data Science',
    concepts: [
      {
        id: 'bias-variance', name: 'Bias\u2013variance trade-off', daysAgo: 2.5, halfLife: 4,
        note: 'Two different ways for a model to be wrong.',
        cards: [
          ['A model has low training error but high validation error. What does this suggest?', ['High variance (overfitting)', 'High bias (underfitting)', 'The learning rate is zero', 'The data has no noise'],
            'The model fits the training set closely but does not generalise. That gap is the typical sign of high variance.'],
          ['Which change usually reduces variance?', ['Stronger regularisation', 'A deeper decision tree', 'Fewer training examples', 'Many more polynomial features'],
            'Regularisation limits how closely the model can follow the training data. That lowers variance, usually at the cost of a little more bias.'],
        ],
      },
      {
        id: 'p-values', name: 'P-values', daysAgo: 6, halfLife: 4,
        note: 'Often used, often misread.',
        cards: [
          ['What does a p-value of 0.03 mean?', ['If the null hypothesis were true, results at least this extreme would occur about 3% of the time', 'There is a 3% chance that the null hypothesis is true', 'There is a 97% chance that the result will replicate', 'The effect size is 3%'],
            'A p-value is calculated assuming that the null hypothesis is true. It says how surprising the data would be, not how likely the hypothesis is.'],
          ['You run 20 independent tests at \u03b1 = 0.05 and every null hypothesis is true. How many false positives do you expect on average?', ['1', '0', '5', '10'],
            '20 \u00d7 0.05 = 1. This is why running many comparisons calls for a correction such as Bonferroni.'],
        ],
      },
      {
        id: 'cross-validation', name: 'Cross-validation', daysAgo: 2, halfLife: 8,
        note: 'Estimate performance on data the model has not seen.',
        cards: [
          ['In 5-fold cross-validation, how many times is each example used for validation?', ['Once', 'Four times', 'Five times', 'Never'],
            'The data is split into five parts and each part is the validation set exactly once. Each example is used for training in the other four rounds.'],
          ['Why can random k-fold splits mislead you on time series data?', ['The model can train on the future and be tested on the past', 'Time series are always too short', 'It makes every fold the same size', 'It removes the trend from the data'],
            'Random splits leak future information into training. Use splits that respect time order, such as an expanding training window.'],
        ],
      },
      {
        id: 'precision-recall', name: 'Precision and recall', daysAgo: 3, halfLife: 8,
        note: 'Two questions about a classifier\u2019s positive predictions.',
        cards: [
          ['A model flags 10 emails as spam and 8 really are spam. There were 16 spam emails in total. What is its recall?', ['50%', '80%', '62.5%', '100%'],
            'Recall is the share of real positives that were found: 8 / 16 = 50%. The 80% figure is precision: 8 correct out of 10 flagged.'],
          ['When does recall usually matter more than precision?', ['When missing a real case is very costly, as in disease screening', 'When false alarms are the most costly mistake', 'When the classes are perfectly balanced', 'When you only need a fast model'],
            'High recall means few missed cases. In screening, a false alarm can be checked again, but a missed case may go untreated.'],
        ],
      },
      {
        id: 'data-leakage', name: 'Data leakage', daysAgo: 4.5, halfLife: 8,
        note: 'When training sees something it won\u2019t have in real use.',
        cards: [
          ['You fit a StandardScaler on the full dataset and then split into train and test. What is the problem?', ['Test set statistics leak into training', 'Scaling removes the labels', 'The scaler only works on test data', 'There is no problem'],
            'The mean and standard deviation now include test rows, so the test score is no longer a clean estimate. Split first, then fit the scaler on the training set only.'],
          ['Which feature is most likely to leak when predicting whether a customer will cancel?', ['Date the account was closed', 'Months as a customer', 'Plan type at sign-up', 'Support tickets in the previous quarter'],
            'A closing date exists only once the customer has cancelled. It gives away the answer and would not be available when predicting.'],
        ],
      },
      {
        id: 'gradient-descent', name: 'Gradient descent', daysAgo: 1, halfLife: 4,
        note: 'Step downhill on the loss surface.',
        cards: [
          ['In w = w \u2212 \u03b7 \u00b7 \u2207L(w), why is the gradient subtracted?', ['The gradient points towards the steepest increase in loss', 'Gradients are always negative', 'It keeps the weights positive', 'It cancels out the learning rate'],
            'The gradient points uphill. Moving in the opposite direction makes the loss smaller, as long as the step is small enough.'],
          ['Training loss jumps up and down and then grows. What should you try first?', ['Lower the learning rate', 'Raise the learning rate', 'Remove the validation set', 'Train for more epochs'],
            'Steps that are too large overshoot the minimum, and the loss can diverge. A smaller learning rate is the usual first fix.'],
        ],
      },
    ],
  },
];

export function sampleState(nowMs) {
  const state = emptyState();
  for (const subject of CONTENT) {
    state.subjects.push({ id: subject.id, name: subject.name, createdAt: nowMs });
    for (const c of subject.concepts) {
      state.concepts.push({
        id: c.id,
        subjectId: subject.id,
        name: c.name,
        note: c.note,
        halfLifeDays: c.halfLife,
        startHalfLifeDays: c.halfLife,
        lastReviewedAt: nowMs - c.daysAgo * DAY_MS,
        createdAt: nowMs - c.daysAgo * DAY_MS,
      });
      c.cards.forEach(([question, [correct, ...wrong], explanation], i) => {
        // Spread the correct answer over different positions.
        const correctIndex = (c.id.length + i) % (wrong.length + 1);
        const options = [...wrong];
        options.splice(correctIndex, 0, correct);
        state.flashcards.push({
          id: `${c.id}-${i + 1}`, conceptId: c.id, question, options, correctIndex, explanation, createdAt: nowMs,
        });
      });
    }
  }
  return state;
}
