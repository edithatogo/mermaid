import { describe, expect, it } from 'vitest';
import type { ParsedDiagram, ParsedFlow, ParsedNode } from './parser/bpmn.parser.js';
import { validateMessageEventEndpoints } from './messageFlowValidation.js';

const task = (id: string): ParsedNode => ({
  id,
  label: id,
  level: 1,
  kind: 'activity',
  keyword: 'task',
});

const event = (id: string, keyword: string, qualifier = 'message'): ParsedNode => ({
  id,
  label: id,
  level: 1,
  kind: 'event',
  keyword,
  qualifier,
});

const diagram = (
  source: ParsedNode,
  target: ParsedNode,
  kind: ParsedFlow['kind'] = 'message'
): ParsedDiagram => ({
  direction: 'LR',
  nodes: [source, target],
  flows: [{ from: source.id, to: target.id, kind }],
});

describe('BPMN message event endpoints', () => {
  const accepted: [string, ParsedNode, ParsedNode][] = [
    ['task to message start', task('s'), event('t', 'start')],
    ['message end to task', event('s', 'end'), task('t')],
    ['message throw to message catch', event('s', 'throw'), event('t', 'intermediate')],
  ];

  it.each(accepted)('accepts %s', (_name, source, target) => {
    expect(() => validateMessageEventEndpoints(diagram(source, target))).not.toThrow();
  });

  const rejected: [string, ParsedNode, ParsedNode, string][] = [
    ['message start sending', event('s', 'start'), task('t'), 'source "s"'],
    ['message catch sending', event('s', 'intermediate'), task('t'), 'source "s"'],
    ['message end receiving', task('s'), event('t', 'end'), 'target "t"'],
    ['message throw receiving', task('s'), event('t', 'throw'), 'target "t"'],
    ['timer start sending', event('s', 'start', 'timer'), task('t'), 'source "s"'],
  ];

  it.each(rejected)('rejects %s', (_name, source, target, endpoint) => {
    expect(() => validateMessageEventEndpoints(diagram(source, target))).toThrow(endpoint);
  });

  it.each(['sequence', 'association'] as const)('leaves %s flow validation unchanged', (kind) => {
    expect(() =>
      validateMessageEventEndpoints(diagram(event('s', 'start', 'timer'), event('t', 'end'), kind))
    ).not.toThrow();
  });

  it('leaves non-event endpoint validation to its existing owner', () => {
    const pool: ParsedNode = { id: 'p', label: 'Pool', level: 0, kind: 'pool', keyword: 'pool' };
    expect(() => validateMessageEventEndpoints(diagram(pool, task('t')))).not.toThrow();
  });

  it('preserves the supplied nodes and flows', () => {
    const input = diagram(event('s', 'end'), event('t', 'start'));
    const original = structuredClone(input);
    validateMessageEventEndpoints(input);
    expect(input).toEqual(original);
  });
});
