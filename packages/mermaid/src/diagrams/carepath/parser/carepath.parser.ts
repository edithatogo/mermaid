import { CstParser, EOF } from 'chevrotain';
import {
  AccDescrKeyword,
  AccTitleKeyword,
  Arrow,
  BetaHeader,
  CarepathHeader,
  carepathTokens,
  Identifier,
  Newline,
  StepKeyword,
  StringLiteral,
  TitleKeyword,
} from './carepath.tokens.js';

export class CarepathParser extends CstParser {
  public document = this.RULE('document', () => {
    this.MANY(() => this.CONSUME(Newline));
    this.OR([{ ALT: () => this.CONSUME(BetaHeader) }, { ALT: () => this.CONSUME(CarepathHeader) }]);
    this.MANY2(() => {
      this.CONSUME2(Newline);
      this.OPTION(() => this.SUBRULE(this.statement));
    });
    this.CONSUME(EOF);
  });

  public statement = this.RULE('statement', () => {
    this.OR([
      { ALT: () => this.SUBRULE(this.stepStatement) },
      { ALT: () => this.SUBRULE(this.edgeStatement) },
      { ALT: () => this.SUBRULE(this.metadataStatement) },
    ]);
  });

  public stepStatement = this.RULE('stepStatement', () => {
    this.CONSUME(StepKeyword);
    this.CONSUME(Identifier);
    this.CONSUME(StringLiteral);
  });

  public edgeStatement = this.RULE('edgeStatement', () => {
    this.CONSUME(Identifier, { LABEL: 'source' });
    this.CONSUME(Arrow);
    this.CONSUME2(Identifier, { LABEL: 'target' });
    this.CONSUME(StringLiteral);
  });

  public metadataStatement = this.RULE('metadataStatement', () => {
    this.OR([
      { ALT: () => this.CONSUME(TitleKeyword) },
      { ALT: () => this.CONSUME(AccTitleKeyword) },
      { ALT: () => this.CONSUME(AccDescrKeyword) },
    ]);
    this.CONSUME(StringLiteral);
  });

  constructor() {
    // A second token distinguishes `step identifier` from the valid edge prefix
    // `step -->`; keyword identifiers need no suppressed ambiguity or fallback.
    super(carepathTokens, { maxLookahead: 2, recoveryEnabled: false });
    this.performSelfAnalysis();
  }
}
