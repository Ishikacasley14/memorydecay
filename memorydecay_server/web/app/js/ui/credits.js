// The credit that Open Trivia DB's licence asks for, shown wherever its
// questions appear.

import { h, outLink } from './dom.js';
import { TRIVIA_SITE } from '../data/opentdb.js';
import { LICENCE } from '../data/wiki.js';

export const triviaCredit = (what = 'Question') => h('p', { class: 'credit' },
  `${what} from `, outLink(TRIVIA_SITE, 'Open Trivia DB'), ', by its contributors, under ', outLink(LICENCE.url, LICENCE.name), '.');
