// Pop-up forms and confirmations, built on the browser's own <dialog>.

import { h } from './dom.js';
import { ValidationError, LIMITS } from '../data/schema.js';

function open(title, body, { submitLabel, danger = false, onSubmit }) {
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const form = h('form', { method: 'dialog', novalidate: true },
    h('h2', null, title), body, error,
    h('div', { class: 'dialog-actions' },
      h('button', { type: 'button', class: 'button quiet', onclick: () => dialog.close() }, 'Cancel'),
      h('button', { type: 'submit', class: danger ? 'button danger' : 'button primary' }, submitLabel)));
  const dialog = h('dialog', { onclose: () => dialog.remove() }, form);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    try {
      onSubmit(form);
      dialog.close();
    } catch (err) {
      if (!(err instanceof ValidationError)) throw err;
      error.textContent = err.message;
      error.hidden = false;
      const field = form.querySelector(`[data-field="${err.field}"]`);
      field?.setAttribute('aria-invalid', 'true');
      field?.focus();
    }
  });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint && h('span', { class: 'hint' }, hint));
}

export function confirmDialog({ title, message, confirmLabel, onConfirm }) {
  open(title, h('p', null, message), { submitLabel: confirmLabel, danger: true, onSubmit: onConfirm });
}

export function subjectDialog(store, subject = null) {
  const name = h('input', { type: 'text', 'data-field': 'name', maxlength: LIMITS.name, value: subject?.name ?? '', autofocus: true });
  open(subject ? 'Rename subject' : 'New subject', field('Subject name', name), {
    submitLabel: subject ? 'Save name' : 'Add subject',
    onSubmit: () => (subject ? store.renameSubject(subject.id, name.value) : store.addSubject(name.value)),
  });
}

export function conceptDialog(store, { concept = null, subjectId = null } = {}) {
  const name = h('input', { type: 'text', 'data-field': 'name', maxlength: LIMITS.name, value: concept?.name ?? '', autofocus: true });
  const subject = h('select', { value: concept?.subjectId ?? subjectId ?? store.state.subjects[0].id },
    store.state.subjects.map((x) => h('option', { value: x.id }, x.name)));
  const note = h('textarea', { rows: 2, 'data-field': 'note', maxlength: LIMITS.note, value: concept?.note ?? '' });
  const studied = h('input', { type: 'number', 'data-field': 'days', min: 0, max: 365, step: 'any', inputmode: 'decimal', value: '0' });
  open(concept ? 'Edit concept' : 'New concept', h('div', null,
    field('Concept name', name),
    field('Subject', subject),
    field('Note (optional)', note),
    !concept && field('Days since you last studied it', studied,
      `Use 0 if you studied it today. Its half-life starts at ${store.state.settings.initialHalfLifeDays} days.`)), {
    submitLabel: concept ? 'Save concept' : 'Add concept',
    onSubmit: () => {
      const input = { name: name.value, subjectId: subject.value, note: note.value };
      if (concept) store.updateConcept(concept.id, input);
      else store.addConcept({ ...input, daysSinceStudied: studied.value });
    },
  });
}

/** `onSave` replaces the usual saving, for drafts that aren't in the library yet. */
export function cardDialog(store, conceptId, card = null, onSave = null) {
  const question = h('textarea', { rows: 2, 'data-field': 'question', maxlength: LIMITS.question, autofocus: true, value: card?.question ?? '' });
  const explanation = h('textarea', { rows: 3, 'data-field': 'explanation', maxlength: LIMITS.explanation, value: card?.explanation ?? '' });
  const code = h('textarea', { rows: card?.code ? 8 : 2, class: 'code-input', 'data-field': 'code', maxlength: LIMITS.code, spellcheck: 'false', value: card?.code ?? '' });
  const rows = [0, 1, 2, 3].map((i) => ({
    radio: h('input', { type: 'radio', name: 'correct', value: String(i), checked: i === (card?.correctIndex ?? 0), 'aria-label': `Choice ${i + 1} is correct` }),
    text: h('input', {
      type: 'text', maxlength: LIMITS.option, 'aria-label': `Choice ${i + 1}`, 'data-field': i === 0 ? 'options' : null,
      placeholder: i < 2 ? `Choice ${i + 1}` : `Choice ${i + 1} (optional)`, value: card?.options[i] ?? '',
    }),
  }));
  open(card ? 'Edit flashcard' : 'New flashcard', h('div', null,
    field('Question', question),
    field('Code (optional)', code),
    h('fieldset', { class: 'choices' },
      h('legend', null, 'Answer choices'),
      h('p', { class: 'hint' }, 'Select the circle beside the correct answer. Choices are shuffled in the quiz.'),
      rows.map((r) => h('div', { class: 'choice-row' }, r.radio, r.text))),
    field('Why is that the answer?', explanation, 'Shown after every answer. This is the corrective feedback.')), {
    submitLabel: card ? 'Save flashcard' : 'Add flashcard',
    onSubmit: () => {
      const input = {
        question: question.value,
        code: code.value,
        options: rows.map((r) => r.text.value),
        correctIndex: rows.findIndex((r) => r.radio.checked),
        explanation: explanation.value,
      };
      if (onSave) onSave(input);
      else if (card) store.updateCard(card.id, input);
      else store.addCard(conceptId, input);
    },
  });
}
