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
const isMultipleEvent = (e: BpmnElement): e is BpmnEvent =>
  e.kind === 'event' && (e.trigger === 'multiple' || e.trigger === 'parallel-multiple');

interface BoundTriggerMembers {
  readonly elements: readonly Ranged<BpmnElement>[];
  readonly invalidMembers: Set<string>;
}

/** Bind complete member lists without sharing the caller's arrays or guessing absent members. */
export function bindTriggerMembers(
  elements: readonly Ranged<BpmnElement>[],
  declarations: Readonly<Record<string, readonly MultipleEventTrigger[]>> | undefined,
  missing: Range,
  d: Diagnostics
): BoundTriggerMembers {
  const invalidMembers = new Set<string>();
  if (declarations === undefined) return { elements, invalidMembers };
  if (!isRecord(declarations)) {
    d.error(
      codes.BPMN_TRIGGER,
      'Multiple-event trigger members must be a map keyed by event id.',
      missing
    );
    for (const { item } of elements) if (isMultipleEvent(item)) invalidMembers.add(item.id);
    return { elements, invalidMembers };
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
  const bound = elements.map((entry) => {
    const { item, range } = entry;
    if (!Object.hasOwn(declarations, item.id)) return entry;
    if (!isMultipleEvent(item)) {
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
      invalidMembers.add(item.id);
      return entry;
    }
    let valid = members.length >= 2;
    if (!valid)
      d.error(
        codes.BPMN_TRIGGER,
        `A multiple event needs at least two EventDefinitions; \`${item.id}\` has ${members.length}.`,
        range
      );
    for (const trigger of new Set(members))
      if (!checkMember(item, trigger, range, d)) valid = false;
    if (!valid) {
      invalidMembers.add(item.id);
      return entry;
    }
    return { ...entry, item: { ...item, triggerMembers: [...members] } };
  });
  return { elements: bound, invalidMembers };
}

function checkMember(
  e: BpmnEvent,
  trigger: MultipleEventTrigger,
  range: Range,
  d: Diagnostics
): boolean {
  if (!SUPPORTED.has(trigger)) {
    d.error(
      codes.BPMN_TRIGGER,
      `The multiple-event membership profile does not support \`${trigger}\`; use message, timer, conditional, signal, error or escalation members.`,
      range
    );
    return false;
  }
  if (!TRIGGERS_AT[e.type].includes(trigger)) {
    d.error(
      codes.BPMN_TRIGGER,
      `A \`${e.type}\` event cannot have the member trigger \`${trigger}\`.`,
      range
    );
    return false;
  }
  return true;
}
