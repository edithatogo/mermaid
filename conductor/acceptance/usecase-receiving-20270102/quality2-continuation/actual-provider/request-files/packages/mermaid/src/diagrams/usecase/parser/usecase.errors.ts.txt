export interface UsecaseSourceLocation {
  line: number;
  column: number;
  start: number;
  end: number;
}

/** A real source position, shared by lexical, syntactic and semantic failures. */
export class UsecaseParseError extends Error implements UsecaseSourceLocation {
  readonly line: number;
  readonly column: number;
  readonly start: number;
  readonly end: number;

  constructor(message: string, location: UsecaseSourceLocation) {
    super(message);
    this.name = 'UsecaseParseError';
    this.line = location.line;
    this.column = location.column;
    this.start = location.start;
    this.end = location.end;
  }
}

export const sourceLocation = (
  source: string,
  offset: number,
  endOffset = offset
): UsecaseSourceLocation => {
  const start =
    Number.isSafeInteger(offset) && offset >= 0 ? Math.min(offset, source.length) : source.length;
  const end =
    Number.isSafeInteger(endOffset) && endOffset >= start
      ? Math.min(endOffset, source.length)
      : start;
  let line = 1;
  let column = 1;
  for (let index = 0; index < start; index++) {
    if (source[index] === '\r') {
      line++;
      column = 1;
    } else if (source[index] === '\n') {
      if (index === 0 || source[index - 1] !== '\r') {
        line++;
        column = 1;
      }
    } else {
      column++;
    }
  }
  return { line, column, start, end };
};
