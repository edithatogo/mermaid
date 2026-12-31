import * as fc from 'fast-check';
import adapter from './adapter.js';
export default {
  ...adapter,
  validCases: fc.constant({
    source: 'harness\nnode n0 "Actual"',
    expected: { nodes: [], accTitle: '', accDescr: '', title: '' },
  }),
};
