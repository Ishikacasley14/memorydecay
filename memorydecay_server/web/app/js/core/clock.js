// One question, one place to ask it: "what time is it?"
// The rest of the app never calls Date.now() directly. Real mode uses an offset
// of 0; demo mode adds simulated days. Tests can pass a fixed time source.

import { DAY_MS } from './config.js';

export function createClock({ getOffsetDays = () => 0, source = Date.now } = {}) {
  return {
    now: () => source() + getOffsetDays() * DAY_MS,
    offsetDays: () => getOffsetDays(),
    isSimulated: () => getOffsetDays() !== 0,
  };
}
