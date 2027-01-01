import type { CstChildrenDictionary, CstNode, IToken } from 'chevrotain';
import type { CarepathModel, CarepathSourceSpan, CarepathStatement } from '../carepathTypes.js';
import type { CarepathParser } from './carepath.parser.js';
import { buildCarepathModel } from './carepathModelBuilder.js';

export interface CarepathVisitor {
  visit(cst: CstNode): CarepathModel;
}

function token(ctx: CstChildrenDictionary, name: string): IToken {
  const entry = ctx[name]?.[0];
  if (!entry || !('image' in entry)) {
    throw new Error(`Carepath CST is missing token ${name}.`);
  }
  return entry;
}

function child(ctx: CstChildrenDictionary, name: string): CstNode {
  const entry = ctx[name]?.[0];
  if (!entry || !('children' in entry)) {
    throw new Error(`Carepath CST is missing rule ${name}.`);
  }
  return entry;
}

function sourceSpan(value: IToken): CarepathSourceSpan {
  const { startLine, startColumn, startOffset, endOffset } = value;
  if (
    typeof startLine !== 'number' ||
    !Number.isInteger(startLine) ||
    startLine < 1 ||
    typeof startColumn !== 'number' ||
    !Number.isInteger(startColumn) ||
    startColumn < 1 ||
    !Number.isInteger(startOffset) ||
    startOffset < 0 ||
    typeof endOffset !== 'number' ||
    !Number.isInteger(endOffset) ||
    endOffset < startOffset
  ) {
    throw new Error('Carepath semantic tokens require concrete source positions.');
  }
  return { line: startLine, column: startColumn, offset: startOffset, endOffset: endOffset + 1 };
}

function stringValue(ctx: CstChildrenDictionary): string {
  const value: unknown = JSON.parse(token(ctx, 'StringLiteral').image);
  if (typeof value !== 'string') {
    throw new Error('Carepath string tokens must contain a JSON string.');
  }
  return value;
}

export function createCarepathVisitor(parser: CarepathParser, defaultTitle = ''): CarepathVisitor {
  const BaseVisitor = parser.getBaseCstVisitorConstructor<
    undefined,
    CarepathModel | CarepathStatement
  >();

  class ModelVisitor extends BaseVisitor {
    constructor() {
      super();
      this.validateVisitor();
    }

    document(ctx: CstChildrenDictionary): CarepathModel {
      const statements = (ctx.statement ?? []).map(
        (statement) => this.visit(statement as CstNode) as CarepathStatement
      );
      return buildCarepathModel(statements, defaultTitle);
    }

    statement(ctx: CstChildrenDictionary): CarepathStatement {
      for (const name of ['stepStatement', 'edgeStatement', 'metadataStatement']) {
        if (ctx[name]) {
          return this.visit(child(ctx, name)) as CarepathStatement;
        }
      }
      throw new Error('Carepath CST statement has no recognized production.');
    }

    stepStatement(ctx: CstChildrenDictionary): CarepathStatement {
      const id = token(ctx, 'Identifier');
      return { kind: 'step', id: id.image, label: stringValue(ctx), location: sourceSpan(id) };
    }

    edgeStatement(ctx: CstChildrenDictionary): CarepathStatement {
      const source = token(ctx, 'source');
      const target = token(ctx, 'target');
      return {
        kind: 'edge',
        source: source.image,
        target: target.image,
        label: stringValue(ctx),
        location: sourceSpan(source),
        targetLocation: sourceSpan(target),
      };
    }

    metadataStatement(ctx: CstChildrenDictionary): CarepathStatement {
      const fields = [
        ['TitleKeyword', 'title'],
        ['AccTitleKeyword', 'accTitle'],
        ['AccDescrKeyword', 'accDescr'],
      ] as const;
      for (const [name, kind] of fields) {
        if (ctx[name]) {
          return { kind, value: stringValue(ctx), location: sourceSpan(token(ctx, name)) };
        }
      }
      throw new Error('Carepath CST metadata has no recognized field.');
    }
  }

  const visitor = new ModelVisitor();
  return {
    visit(cst): CarepathModel {
      if (cst.name !== 'document') {
        throw new Error('Carepath model construction requires a document CST.');
      }
      return visitor.visit(cst) as CarepathModel;
    },
  };
}
