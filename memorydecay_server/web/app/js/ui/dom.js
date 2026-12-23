// A tiny helper for building page elements. Text is always inserted as text,
// never as HTML, so a flashcard that contains "<script>" is simply displayed.

function apply(node, props, children) {
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'style') for (const [k, v] of Object.entries(value)) node.style.setProperty(k, v);
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  // A <select> can only take its value once its options exist.
  if (node.tagName === 'SELECT' && props?.value !== undefined) node.value = props.value;
  return node;
}

/** h('p', { class: 'lead' }, 'Hello ', h('b', null, 'you')) */
export const h = (tag, props, ...children) => apply(document.createElement(tag), props, children);
/** The same thing for SVG drawings. */
export const s = (tag, props, ...children) =>
  apply(document.createElementNS('http://www.w3.org/2000/svg', tag), props, children);

const STATUS = { urgent: 'Urgent', attention: 'Needs attention', stable: 'Stable' };
export const statusLabel = (status) => STATUS[status];

/** Colour is never the only signal: each status also has a shape and a word. */
export function statusBadge(status) {
  const shape = {
    urgent: () => s('path', { d: 'M6 1 11 10.5H1z' }),
    attention: () => s('path', { d: 'M6 .8 11.2 6 6 11.2.8 6z' }),
    stable: () => s('circle', { cx: 6, cy: 6, r: 4.8 }),
  }[status]();
  return h('span', { class: `status status-${status}` },
    s('svg', { viewBox: '0 0 12 12', 'aria-hidden': 'true' }, shape), STATUS[status]);
}

export function meter(recall, status) {
  return h('span', { class: `meter meter-${status}`, 'aria-hidden': 'true' },
    h('span', { class: 'meter-fill', style: { width: `${recall * 100}%` } }),
    h('span', { class: 'meter-line' }));
}

export function pageHeader(title, lead, ...actions) {
  return h('header', { class: 'page-head' },
    h('div', null, h('h1', { tabindex: '-1' }, title), lead && h('p', { class: 'lead' }, lead)),
    actions.length > 0 && h('div', { class: 'actions' }, actions));
}

export function segmented(label, options, current, onPick) {
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label },
    options.map(([value, text]) => h('button', {
      type: 'button', 'aria-pressed': String(value === current), 'data-focus': `${label}-${value}`, onclick: () => onPick(value),
    }, text)));
}

/** Code keeps its line breaks and scrolls inside its own box on small screens. */
export const codeBlock = (code) => h('pre', { class: 'code', tabindex: '0', role: 'region', 'aria-label': 'Code' }, h('code', null, code));
/** Opens in a new tab and doesn't tell the other site where the click came from. */
export const outLink = (url, ...text) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text, h('span', { class: 'sr-only' }, ' (opens in a new tab)'));
