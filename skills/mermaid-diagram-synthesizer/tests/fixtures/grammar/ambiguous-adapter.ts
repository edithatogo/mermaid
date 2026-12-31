import { createToken, CstParser } from 'chevrotain';
import adapter from './adapter.js';
const Ambiguous = createToken({ name: 'Ambiguous', pattern: 'harness' });
class AmbiguousParser extends CstParser {
  public document = this.RULE('document', () => {
    this.OR([{ ALT: () => this.CONSUME(Ambiguous) }, { ALT: () => this.CONSUME2(Ambiguous) }]);
  });
  constructor() {
    super([Ambiguous]);
    this.performSelfAnalysis();
  }
}
export default { ...adapter, createParser: () => new AmbiguousParser() };
