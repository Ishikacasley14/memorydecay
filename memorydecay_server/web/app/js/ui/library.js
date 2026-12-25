import { h, statusBadge, pageHeader, codeBlock, outLink } from './dom.js';
import { percent, days } from './format.js';
import { subjectDialog, conceptDialog, cardDialog, confirmDialog, field } from './dialogs.js';
import { rankConcepts } from '../core/scheduler.js';
import { triviaCredit } from './credits.js';
import { MODEL } from '../core/config.js';
import { ValidationError } from '../data/schema.js';

const openConcepts = new Set(); // remembers which concepts are unfolded
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const small = (text, label, onclick, extra = '') =>
  h('button', { type: 'button', class: `text-button ${extra}`, 'aria-label': label, 'data-focus': label, onclick }, text);

function cardItem(store, card) {
  return h('li', { class: 'card' },
    h('p', { class: 'card-q' }, card.question),
    card.code && codeBlock(card.code),
    card.origin === 'ai' && h('p', { class: 'hint' }, 'Drafted with AI and approved by you.'),
    card.origin === 'opentdb' && triviaCredit(),
    h('details', null,
      h('summary', null, 'Show answer'),
      h('p', { class: 'card-a' }, card.options[card.correctIndex]),
      h('p', { class: 'card-why' }, card.explanation)),
    h('div', { class: 'row-actions' },
      small('Edit', `Edit flashcard: ${card.question}`, () => cardDialog(store, card.conceptId, card)),
      small('Delete', `Delete flashcard: ${card.question}`, () => confirmDialog({
        title: 'Delete this flashcard?',
        message: 'The question is removed. Past answers stay in the concept\u2019s history.',
        confirmLabel: 'Delete flashcard',
        onConfirm: () => store.deleteCard(card.id),
      }), 'warn')));
}

function conceptItem(store, entry) {
  const { concept } = entry;
  const cards = store.state.flashcards.filter((f) => f.conceptId === concept.id);
  const attempts = store.state.attempts.filter((a) => a.conceptId === concept.id).length;
  const details = h('details', { class: 'concept', open: openConcepts.has(concept.id), 'data-concept': concept.id },
    h('summary', null,
      h('span', { class: 'concept-name' }, concept.name),
      h('span', { class: 'concept-cards' }, count(cards.length, 'card')),
      h('span', { class: 'concept-percent' }, percent(entry.recall)),
      statusBadge(entry.status)),
    h('div', { class: 'concept-body' },
      concept.note && h('p', { class: 'note' }, concept.note),
      (concept.source || concept.catalogId) && h('p', { class: 'hint' },
        concept.source && ['Source: ', outLink(concept.source.url, concept.source.title), '. '],
        concept.catalogId && h('a', { href: `#/explore/${encodeURIComponent(concept.catalogId)}` }, 'See it in Explore')),
      cards.length ? h('ul', { class: 'cards' }, cards.map((c) => cardItem(store, c)))
        : h('p', { class: 'empty' }, 'No flashcards yet. Add one so this concept can appear in quizzes.'),
      h('div', { class: 'row-actions' },
        small('Add flashcard', `Add flashcard to ${concept.name}`, () => cardDialog(store, concept.id)),
        small('Edit concept', `Edit concept ${concept.name}`, () => conceptDialog(store, { concept })),
        small('Delete concept', `Delete concept ${concept.name}`, () => confirmDialog({
          title: `Delete \u201c${concept.name}\u201d?`,
          message: `This also deletes ${count(cards.length, 'flashcard')} and ${count(attempts, 'past answer')}. It can\u2019t be undone.`,
          confirmLabel: 'Delete concept',
          onConfirm: () => store.deleteConcept(concept.id),
        }), 'warn'))));
  details.addEventListener('toggle', () => {
    if (details.open) openConcepts.add(concept.id); else openConcepts.delete(concept.id);
  });
  return details;
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function settings(store) {
  const input = h('input', { type: 'number', id: 'initial-half-life', min: MODEL.minHalfLifeDays, max: MODEL.maxHalfLifeDays, step: 'any', value: store.state.settings.initialHalfLifeDays });
  const message = h('p', { class: 'hint', role: 'status' });
  const real = store.mode === 'real';
  return h('section', { class: 'settings' },
    h('h2', null, 'Model and data'),
    h('form', {
      class: 'inline-form',
      novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        const status = () => document.querySelector('.settings [role=status]');
        try {
          store.setInitialHalfLife(input.value);
          status().textContent = `Saved. New concepts will start at ${days(store.state.settings.initialHalfLifeDays)}. Existing concepts keep theirs.`;
        } catch (err) {
          if (!(err instanceof ValidationError)) throw err;
          status().textContent = err.message;
        }
      },
    }, field('Starting half-life for new concepts, in days', input), h('button', { type: 'submit', class: 'button' }, 'Save')),
    message,
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'button', onclick: () => download(`memorydecay-${store.mode === 'demo' ? 'demo' : 'study'}-data.json`, store.exportJson()) }, 'Download data (JSON)'),
      real && h('button', {
        type: 'button', class: 'button', onclick: () => confirmDialog({
          title: 'Replace everything with the samples?',
          message: 'Your subjects, flashcards and quiz history in this browser will be deleted. Download your data first if you want to keep it.',
          confirmLabel: 'Replace my data',
          onConfirm: () => store.restoreSamples(),
        }),
      }, 'Restore samples'),
      real && h('button', {
        type: 'button', class: 'button danger-quiet', onclick: () => confirmDialog({
          title: 'Delete all study data?',
          message: 'Every subject, concept, flashcard and answer in this browser will be deleted. It can\u2019t be undone.',
          confirmLabel: 'Delete everything',
          onConfirm: () => store.clearAll(),
        }),
      }, 'Delete all data')));
}

export function libraryView(store, conceptId) {
  if (conceptId) openConcepts.add(conceptId);
  const { state } = store;
  const ranked = rankConcepts(state, store.clock.now());
  return h('div', null,
    pageHeader('Study library', 'Subjects, concepts and the flashcards that test them.',
      h('button', { type: 'button', class: 'button', 'data-focus': 'new-subject', onclick: () => subjectDialog(store) }, 'New subject'),
      state.subjects.length > 0 && h('button', { type: 'button', class: 'button primary', 'data-focus': 'new-concept', onclick: () => conceptDialog(store) }, 'New concept')),
    !state.subjects.length && h('p', { class: 'empty' }, 'Start with a subject, such as \u201cStatistics\u201d. Then add the concepts you want to remember. You can also pick ready-made topics in ', h('a', { href: '#/explore' }, 'Explore'), '.'),
    state.subjects.map((subject) => {
      const entries = ranked.filter((e) => e.concept.subjectId === subject.id)
        .sort((a, b) => a.concept.name.localeCompare(b.concept.name));
      return h('section', { class: 'subject' },
        h('div', { class: 'subject-head' },
          h('h2', null, subject.name),
          h('div', { class: 'row-actions' },
            small('Add concept', `Add concept to ${subject.name}`, () => conceptDialog(store, { subjectId: subject.id })),
            small('Rename', `Rename ${subject.name}`, () => subjectDialog(store, subject)),
            small('Delete', `Delete subject ${subject.name}`, () => confirmDialog({
              title: `Delete \u201c${subject.name}\u201d?`,
              message: `This also deletes its ${count(entries.length, 'concept')}, with their flashcards and quiz history. It can\u2019t be undone.`,
              confirmLabel: 'Delete subject',
              onConfirm: () => store.deleteSubject(subject.id),
            }), 'warn'))),
        entries.length ? entries.map((e) => conceptItem(store, e)) : h('p', { class: 'empty' }, 'No concepts here yet.'));
    }),
    settings(store));
}
