export interface CarepathNode {
  id: string;
  label: string;
}
export interface CarepathEdge {
  source: string;
  target: string;
  label: string;
}

export interface CarepathModel {
  nodes: CarepathNode[];
  edges: CarepathEdge[];
  title: string;
  accTitle: string;
  accDescr: string;
}

export interface CarepathSourceSpan {
  line: number;
  column: number;
  offset: number;
  endOffset: number;
}

export type CarepathStatement =
  | { kind: 'step'; id: string; label: string; location: CarepathSourceSpan }
  | {
      kind: 'edge';
      source: string;
      target: string;
      label: string;
      location: CarepathSourceSpan;
      targetLocation: CarepathSourceSpan;
    }
  | {
      kind: 'title' | 'accTitle' | 'accDescr';
      value: string;
      location: CarepathSourceSpan;
    };

export class CarepathParseError extends Error {
  readonly line: number;
  readonly column: number;
  readonly offset: number;
  readonly endOffset: number;

  constructor(message: string, location: CarepathSourceSpan, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CarepathParseError';
    this.line = location.line;
    this.column = location.column;
    this.offset = location.offset;
    this.endOffset = location.endOffset;
  }
}
