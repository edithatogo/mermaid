/** Explicit EventDefinition membership supplied through the parser API, not the text grammar. */
import type { Diagnostics, Range } from '@mermaid-js/core/parser-kit';
import * as codes from '../codes.ts';
import type { BpmnElement, BpmnEvent, MultipleEventTrigger } from '../model.ts';
import { TRIGGERS_AT } from './notation.ts';
import type { Ranged } from './rules.ts';

const SUPPORTED: ReadonlySet<MultipleEventTrigger> = /* @__PURE__ */ new Set([
  'message',
  'timer',
  'conditional',
  'signal',
  'error',
  'escalation',
]);

/** Keep runtime array checks from widening a caller's readonly member type. */
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Bind complete member lists without sharing the caller's arrays or guessing absent members. */
export function bindTriggerMembers(
  elements: readonly Ranged<BpmnElement>[],
  declarations: Readonly<Record<string, readonly MultipleEventTrigger[]>> | undefined,
  missing: Range,
  d: Diagnostics
): readonly Ranged<BpmnElement>[] {
  if (declarations === undefined) return elements;
  if (!isRecord(declarations)) {
    d.error(
      codes.BPMN_TRIGGER,
      'Multiple-event trigger members must be a map keyed by event id.',
      missing
    );
    return elements;
  }
  const byId = new Map(elements.map(({ item, range }) => [item.id, range]));
  for (const id of Object.keys(declarations)) {
    if (!byId.has(id))
      d.error(
        codes.BPMN_UNKNOWN_ID,
        `There is no event \`${id}\` for the supplied trigger members.`,
        missing
      );
  }
  return elements.map((entry) => {
    const { item, range } = entry;
    if (!Object.hasOwn(declarations, item.id)) return entry;
    if (item.kind !== 'event' || !['multiple', 'parallel-multiple'].includes(item.trigger)) {
      d.error(
        codes.BPMN_TRIGGER,
        `Trigger members belong to a multiple event; \`${item.id}\` is not one.`,
        range
      );
      return entry;
    }
    const members = declarations[item.id]!;
    if (!isList(members)) {
      d.error(
        codes.BPMN_TRIGGER,
        `Trigger members for \`${item.id}\` must be a complete list.`,
        range
      );
      return entry;
    }
    if (members.length < 2)
      d.error(
        codes.BPMN_TRIGGER,
        `A multiple event needs at least two EventDefinitions; \`${item.id}\` has ${members.length}.`,
        range
      );
    for (const trigger of new Set(members)) checkMember(item, trigger, range, d);
    return { ...entry, item: { ...item, triggerMembers: [...members] } };
  });
}

function checkMember(
  e: BpmnEvent,
  trigger: MultipleEventTrigger,
  range: Range,
  d: Diagnostics
): void {
  if (!SUPPORTED.has(trigger)) {
    d.error(
      codes.BPMN_TRIGGER,
      `The multiple-event membership profile does not support \`${trigger}\`; use message, timer, conditional, signal, error or escalation members.`,
      range
    );
  } else if (!TRIGGERS_AT[e.type].includes(trigger)) {
    d.error(
      codes.BPMN_TRIGGER,
      `A \`${e.type}\` event cannot have the member trigger \`${trigger}\`.`,
      range
    );
  }
}
