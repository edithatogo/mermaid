import adapter from './adapter.js';
export default {
  ...adapter,
  createParser: () => {
    let count = 0;
    while (Number.isFinite(count)) {
      count = (count + 1) % 1_000_000;
    }
    return adapter.createParser();
  },
};
