import { describe, expect, it } from 'vitest';
import { parseBpmn } from '../language.ts';
import type { BpmnParseOptions, BpmnParseResult } from '../language.ts';

type Membership = NonNullable<BpmnParseOptions['multipleEventTriggers']>;

const errors = (result: BpmnParseResult) =>
  result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');

const unverified = (result: BpmnParseResult) =>
  result.diagnostics.filter(
    (diagnostic) => diagnostic.code === 'BPMN_INCOMPLETE' && /unverified/i.test(diagnostic.message)
  );

function collaboration(event: string, direction: 'send' | 'receive'): string {
  const declaration = event.startsWith('boundary') ? `task t\n    ${event} e` : `${event} e`;
  const flow = direction === 'send' ? 'e -.-> q' : 'q -.-> e';
  return `bpmn\npool p\n  ${declaration}\npool q\n${flow}`;
}

function parse(body: string, multipleEventTriggers: Membership): BpmnParseResult {
  return parseBpmn(`bpmn\n${body}`, { multipleEventTriggers });
}

/** BPMN 2.0.2 §10.5: a multiple event's full member list establishes whether it includes a message. */
describe('BPMN message-event membership', () => {
  it.each([
    ['end message', 'send'],
    ['throw message', 'send'],
    ['start message', 'receive'],
    ['intermediate message', 'receive'],
    ['boundary message', 'receive'],
  ] as const)('accepts an explicit %s event in its %s role', (event, direction) => {
    const result = parseBpmn(collaboration(event, direction));
    expect(errors(result)).toEqual([]);
    expect(unverified(result)).toEqual([]);
  });

  it.each(['throw multiple', 'end multiple'])(
    'accepts %s with a declared message result',
    (event) => {
      const result = parseBpmn(collaboration(event, 'send'), {
        multipleEventTriggers: { e: ['message', 'signal'] },
      });
      expect(errors(result)).toEqual([]);
      expect(unverified(result)).toEqual([]);
      expect(result.model.elements.find((element) => element.kind === 'event')).toMatchObject({
        id: 'e',
        trigger: 'multiple',
        triggerMembers: ['message', 'signal'],
      });
    }
  );

  it('rejects a complete receiving membership without a message', () => {
    const result = parseBpmn(collaboration('intermediate parallel-multiple', 'receive'), {
      multipleEventTriggers: { e: ['timer', 'signal'] },
    });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_CONNECTION']);
    expect(unverified(result)).toEqual([]);
  });

  it.each([
    'start multiple',
    'start parallel-multiple',
    'intermediate multiple',
    'intermediate parallel-multiple',
    'boundary multiple',
    'boundary parallel-multiple',
  ])('accepts %s with a declared message trigger', (event) => {
    const result = parseBpmn(collaboration(event, 'receive'), {
      multipleEventTriggers: { e: ['message', 'timer'] },
    });
    expect(errors(result)).toEqual([]);
    expect(unverified(result)).toEqual([]);
  });

  it.each(['throw multiple', 'end multiple'])(
    'rejects %s whose complete members contain no message',
    (event) => {
      const result = parseBpmn(collaboration(event, 'send'), {
        multipleEventTriggers: { e: ['signal', 'escalation'] },
      });
      expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_CONNECTION']);
      expect(unverified(result)).toEqual([]);
    }
  );

  it.each([
    ['end multiple', 'send'],
    ['throw multiple', 'send'],
    ['start multiple', 'receive'],
    ['intermediate parallel-multiple', 'receive'],
    ['boundary parallel-multiple', 'receive'],
  ] as const)('preserves unspecified %s with an exact flow warning', (event, direction) => {
    const source = collaboration(event, direction);
    const flow = direction === 'send' ? 'e -.-> q' : 'q -.-> e';
    const start = source.lastIndexOf(flow);
    const result = parseBpmn(source);
    expect(errors(result)).toEqual([]);
    expect(unverified(result)).toEqual([
      expect.objectContaining({
        severity: 'warning',
        code: 'BPMN_INCOMPLETE',
        range: { start, end: start + flow.length },
      }),
    ]);
    expect(unverified(result)[0]?.message).toMatch(/member/i);
    expect(result.model.elements.find((element) => element.kind === 'event')).not.toHaveProperty(
      'triggerMembers'
    );
  });

  it.each([
    ['start multiple', 'send'],
    ['intermediate multiple', 'send'],
    ['boundary multiple', 'send'],
    ['throw multiple', 'receive'],
    ['end multiple', 'receive'],
  ] as const)('keeps the %s event-role restriction', (event, direction) => {
    const result = parseBpmn(collaboration(event, direction), {
      multipleEventTriggers: { e: ['message', 'signal'] },
    });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_CONNECTION']);
  });

  it.each([
    ['end', 'send'],
    ['throw', 'send'],
    ['start', 'receive'],
  ] as const)('keeps plain %s events out of message flows', (event, direction) => {
    const result = parseBpmn(collaboration(event, direction));
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_CONNECTION']);
  });

  it.each([{ members: [] }, { members: ['message'] }] as const)(
    'requires more than one member: $members',
    ({ members }) => {
      const result = parse('throw multiple e', { e: members });
      expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    }
  );

  it('retains repeated trigger kinds because distinct definitions may have the same kind', () => {
    const result = parseBpmn(collaboration('end multiple', 'send'), {
      multipleEventTriggers: { e: ['message', 'message'] },
    });
    expect(errors(result)).toEqual([]);
    expect(result.model.elements.find((element) => element.kind === 'event')).toMatchObject({
      triggerMembers: ['message', 'message'],
    });
  });

  it('reports an unknown member-map id', () => {
    const result = parse('throw multiple e', { missing: ['message', 'signal'] });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_UNKNOWN_ID']);
  });

  it.each([{ value: null }, { value: [] }, { value: 'message' }])(
    'rejects a malformed member map from a JavaScript caller: $value',
    ({ value }) => {
      const result = parseBpmn('bpmn\nthrow multiple e', {
        multipleEventTriggers: value as never,
      });
      expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    }
  );

  it.each([null, 'message', {}])(
    'rejects a non-list member declaration from a JavaScript caller: %s',
    (members) => {
      const result = parse('throw multiple e', { e: members as never });
      expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    }
  );

  it.each(['end message e', 'task e'])('rejects membership attached to %s', (declaration) => {
    const result = parse(declaration, { e: ['message', 'signal'] });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
  });

  it.each([
    ['end multiple e', ['message', 'timer']],
    ['intermediate multiple e', ['message', 'error']],
    ['start multiple e', ['message', 'error']],
    ['task t\n  boundary multiple e non-interrupting', ['message', 'error']],
  ] as const)('validates member positions and placement in %s', (body, members) => {
    const result = parse(body, { e: members });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
  });

  it('accepts an error member in an interrupting event sub-process start', () => {
    const result = parse('event subprocess t\n  start multiple e', {
      e: ['message', 'error'],
    });
    expect(errors(result)).toEqual([]);
  });

  it.each(['link', 'cancel', 'terminate', 'compensation'])(
    'reports %s as outside the supported compound profile',
    (trigger) => {
      const result = parse('transaction t\n  boundary multiple e', {
        e: ['message', trigger] as never,
      });
      expect(errors(result)).toEqual([
        expect.objectContaining({
          code: 'BPMN_TRIGGER',
        }),
      ]);
      expect(errors(result)[0]?.message).toMatch(/profile/i);
    }
  );

  it.each(['none', 'multiple', 'parallel-multiple', 'unknown'])(
    'rejects the invalid member kind %s supplied by a JavaScript caller',
    (trigger) => {
      const result = parse('throw multiple e', { e: ['message', trigger] as never });
      expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    }
  );

  it('preserves ordinary cancel-event placement outside the compound profile', () => {
    const inside = parseBpmn('bpmn\ntransaction t\n  boundary cancel e');
    const outside = parseBpmn('bpmn\ntask t\n  boundary cancel e');
    expect(errors(inside)).toEqual([]);
    expect(errors(outside).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
  });

  it('warns only on the flow whose multiple-event membership is unverified', () => {
    const source =
      'bpmn\npool p\n  throw multiple e\n  throw multiple f\npool q\ne -.-> q\nf -.-> q';
    const result = parseBpmn(source, {
      multipleEventTriggers: { e: ['message', 'signal'] },
    });
    expect(errors(result)).toEqual([]);
    expect(unverified(result)).toEqual([
      expect.objectContaining({
        range: { start: source.indexOf('f -.-> q'), end: source.length },
      }),
    ]);
  });

  it('copies member lists and keeps parser calls isolated', () => {
    const source = collaboration('end multiple', 'send');
    const members: ('message' | 'signal')[] = ['message', 'signal'];
    const first = parseBpmn(source, { multipleEventTriggers: { e: members } });
    const firstEvent = first.model.elements.find((element) => element.kind === 'event');
    expect(firstEvent?.triggerMembers).toEqual(['message', 'signal']);
    expect(firstEvent?.triggerMembers).not.toBe(members);
    members[0] = 'signal';
    expect(firstEvent?.triggerMembers).toEqual(['message', 'signal']);
    const second = parseBpmn(source);
    expect(second.model.elements.find((element) => element.kind === 'event')).not.toHaveProperty(
      'triggerMembers'
    );
    expect(unverified(second)).toHaveLength(1);
    const third = parseBpmn(source, { multipleEventTriggers: { e: members } });
    expect(errors(third).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_CONNECTION']);
  });

  it.each([
    'pool p\n  end multiple e\n  task t\ne -.-> t',
    'pool p\n  end multiple e\npool q\n  task t\ne --> t',
    'pool p\n  end multiple e\npool q\n  xor g\ne -.-> g',
    'pool p\n  end multiple e\npool q\n  send task t\ne -.-> t',
  ])('preserves existing pool, sequence and non-event rules for %s', (body) => {
    const result = parse(body, { e: ['message', 'signal'] });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_CONNECTION']);
  });
});

describe('invalid BPMN membership declarations', () => {
  it.each([
    { name: 'a null map', value: null },
    { name: 'an array map', value: [] },
    { name: 'a text map', value: 'message' },
    { name: 'a null list', value: { e: null } },
    { name: 'a text list', value: { e: 'message' } },
    { name: 'an object list', value: { e: {} } },
    { name: 'an empty list', value: { e: [] } },
    { name: 'a single signal', value: { e: ['signal'] } },
    { name: 'a single message', value: { e: ['message'] } },
    { name: 'an unsupported kind', value: { e: ['message', 'compensation'] } },
    { name: 'an unknown kind', value: { e: ['message', 'unknown'] } },
    { name: 'a trigger in the wrong position', value: { e: ['message', 'timer'] } },
  ])('reports the primary error for $name without inferring membership', ({ value }) => {
    const result = parseBpmn(collaboration('throw multiple', 'send'), {
      multipleEventTriggers: value as never,
    });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    expect(unverified(result)).toEqual([]);
    expect(result.model.elements.find((element) => element.kind === 'event')).not.toHaveProperty(
      'triggerMembers'
    );
  });

  it('does not bind a member list whose event placement is invalid', () => {
    const result = parseBpmn(collaboration('start multiple', 'receive'), {
      multipleEventTriggers: { e: ['message', 'error'] },
    });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    expect(unverified(result)).toEqual([]);
    expect(result.model.elements.find((element) => element.kind === 'event')).not.toHaveProperty(
      'triggerMembers'
    );
  });

  it.each([
    {
      name: 'a wrong sending role',
      body: 'pool p\n  start multiple e\npool q\ne -.-> q',
      message: /does not send/,
    },
    {
      name: 'a message inside one pool',
      body: 'pool p\n  throw multiple e\n  task t\ne -.-> t',
      message: /between two pools/,
    },
    {
      name: 'a send task at the receiving end',
      body: 'pool p\n  throw multiple e\npool q\n  send task t\ne -.-> t',
      message: /send task/,
    },
  ])('still diagnoses $name when membership is invalid', ({ body, message }) => {
    const result = parse(body, { e: [] });
    const connection = errors(result).find((diagnostic) => diagnostic.code === 'BPMN_CONNECTION');
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual([
      'BPMN_TRIGGER',
      'BPMN_CONNECTION',
    ]);
    expect(connection?.message).toMatch(message);
    expect(unverified(result)).toEqual([]);
  });

  it('keeps a genuinely omitted peer membership distinct from an invalid declaration', () => {
    const source = 'bpmn\npool p\n  throw multiple e\npool q\n  intermediate multiple f\ne -.-> f';
    const result = parseBpmn(source, { multipleEventTriggers: { e: [] } });
    expect(errors(result).map((diagnostic) => diagnostic.code)).toEqual(['BPMN_TRIGGER']);
    expect(unverified(result)).toEqual([
      expect.objectContaining({
        range: { start: source.indexOf('e -.-> f'), end: source.length },
      }),
    ]);
    expect(unverified(result)[0]?.message).toContain('`f`');
    for (const event of result.model.elements.filter((element) => element.kind === 'event')) {
      expect(event).not.toHaveProperty('triggerMembers');
    }
  });
});
