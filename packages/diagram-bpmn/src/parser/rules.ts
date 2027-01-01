/**
 * What each kind of flow may join (BPMN 2.0.2 §7.6, §8.4 and §10), checked once every element is
 * known. A broken rule is an error, since the text is not BPMN; what an unfinished model lacks is
 * a warning (`whole.ts`).
 */
import type { Diagnostics, Range } from '@mermaid-js/core/parser-kit';
import * as codes from '../codes.ts';
import type { BpmnElement, BpmnEvent, BpmnFlow } from '../model.ts';
import { describe } from './notation.ts';
import { capital } from './placement.ts';
import { isStep, poolOf, processOf, type ById } from './structure.ts';
import { checkWhole } from './whole.ts';

export interface Ranged<T> {
  readonly item: T;
  readonly range: Range;
}

/** Checks every flow and every `over` member, then what the whole model lacks. */
export function checkRules(
  elements: readonly Ranged<BpmnElement>[],
  flows: readonly Ranged<BpmnFlow>[],
  members: readonly { readonly id: string; readonly range: Range }[],
  invalidMembers: ReadonlySet<string>,
  d: Diagnostics
): void {
  const byId = new Map<string, BpmnElement>();
  for (const { item } of elements) if (!byId.has(item.id)) byId.set(item.id, item);
  const known = (id: string, range: Range): boolean => {
    if (!byId.has(id)) d.error(codes.BPMN_UNKNOWN_ID, `There is no element \`${id}\`.`, range);
    return byId.has(id);
  };
  for (const { id, range } of members) known(id, range);
  const joined = flows.filter(({ item, range }) =>
    // Both ends are looked up, so that each unknown one is reported.
    [item.source, item.target].map((id) => known(id, range)).every(Boolean)
  );
  const good = joined.filter(({ item, range }) => {
    const why = badFlow(item, byId);
    if (why !== undefined) d.error(codes.BPMN_CONNECTION, why, range);
    else if (item.kind === 'message') warnUnverifiedMembers(item, byId, invalidMembers, range, d);
    return why === undefined;
  });
  checkDefaults(good, d);
  checkWhole(elements, good, byId, d);
}

/** Why a flow whose ends are known does not join them. */
function badFlow(f: BpmnFlow, byId: ById): string | undefined {
  const a = byId.get(f.source)!;
  const b = byId.get(f.target)!;
  switch (f.kind) {
    case 'sequence':
      return badSequence(f, a, b, byId);
    case 'message':
      return badMessage(a, b, byId);
    case 'association':
      return badAssociation(a, b);
    case 'conversation-link':
      return badLink(a, b);
  }
}

// ---- sequence flows -------------------------------------------------------------------

const compensates = (e: BpmnElement): boolean =>
  e.kind === 'activity' && e.modifiers.includes('compensation');

/** Why no sequence flow leaves `e`. */
function noWayOut(e: BpmnElement): string | undefined {
  if (e.kind !== 'event') return undefined;
  if (e.type === 'end') return 'A path stops at its end event: no sequence flow leaves one.';
  if (e.type === 'boundary' && e.trigger === 'compensation')
    return 'A compensation boundary event is joined to its activity by an association (`..>`), not a sequence flow.';
  return e.type === 'throw' && e.trigger === 'link'
    ? 'A throwing link jumps to the link that catches it: no sequence flow leaves it.'
    : undefined;
}

/** Why no sequence flow enters `e`. */
function noWayIn(e: BpmnElement): string | undefined {
  if (e.kind !== 'event') return undefined;
  if (e.type === 'start')
    return 'A process begins at its start event: no sequence flow enters one.';
  if (e.type === 'boundary')
    return 'A boundary event is triggered by its activity: no sequence flow enters one.';
  return e.type === 'intermediate' && e.trigger === 'link'
    ? 'A catching link is reached from the link that throws it: no sequence flow enters it.'
    : undefined;
}

/** Why no sequence flow joins `e` at all. */
function aside(e: BpmnElement): string | undefined {
  if (e.type === 'pool')
    return 'A sequence flow does not join a pool: use a message flow (`-.->`).';
  if (e.kind === 'artifact')
    return `A sequence flow does not join ${describe(e)}: use an association (\`...\` or \`..>\`).`;
  if (!isStep(e))
    return `A sequence flow does not join ${describe(e)}: it joins events, activities and gateways.`;
  if (e.type === 'event-subprocess')
    return 'An event sub-process is started by its own start event: no sequence flow joins it.';
  return compensates(e)
    ? 'A `compensation` activity is outside the normal flow: join it to its boundary event with an association (`..>`).'
    : undefined;
}

function badSequence(f: BpmnFlow, a: BpmnElement, b: BpmnElement, byId: ById): string | undefined {
  const end = noWayOut(a) ?? noWayIn(b) ?? aside(a) ?? aside(b);
  if (end !== undefined) return end;
  if (poolOf(a, byId) !== poolOf(b, byId))
    return 'A sequence flow stays in its pool: between pools, use a message flow (`-.->`).';
  if (processOf(a, byId) !== processOf(b, byId))
    return 'A sequence flow does not cross the border of a sub-process: join it to the sub-process itself.';
  return badCondition(f, a);
}

const DECIDES: ReadonlySet<string> = /* @__PURE__ */ new Set(['xor', 'or', 'complex']);

function badCondition({ modifiers }: BpmnFlow, from: BpmnElement): string | undefined {
  if (from.kind === 'activity') return undefined;
  if (modifiers.includes('default') && !DECIDES.has(from.type))
    return `A \`default\` flow leaves an exclusive, inclusive or complex gateway or an activity, not ${describe(from)}.`;
  return modifiers.includes('conditional')
    ? 'A `conditional` flow leaves an activity; out of a gateway, the label says the condition.'
    : undefined;
}

function checkDefaults(flows: readonly Ranged<BpmnFlow>[], d: Diagnostics): void {
  const seen = new Set<string>();
  for (const { item, range } of flows) {
    if (!item.modifiers.includes('default')) continue;
    if (seen.has(item.source))
      d.error(codes.BPMN_CONNECTION, `\`${item.source}\` already has a default flow.`, range);
    seen.add(item.source);
  }
}

// ---- the other flows ------------------------------------------------------------------

function badMessage(a: BpmnElement, b: BpmnElement, byId: ById): string | undefined {
  const from = poolOf(a, byId);
  const to = poolOf(b, byId);
  if (!from && !to) return 'A message flow goes between two pools, and neither end is in one.';
  if (from === to)
    return 'A message flow goes between two pools; inside one, use a sequence flow (`-->`).';
  return badEnd(a, 'send') ?? badEnd(b, 'receive');
}

/** Why `e` does not send, or does not receive, a message. */
function badEnd(e: BpmnElement, does: 'send' | 'receive'): string | undefined {
  if (e.type === 'pool') return undefined;
  if (e.kind === 'event') return badMessageEvent(e, does);
  if (e.kind !== 'activity')
    return `${capital(describe(e))} does not ${does} messages: a pool, an activity or a message event does.`;
  const other = does === 'send' ? 'receive' : 'send';
  return e.type === 'task' && e.task === other
    ? `\`${e.id}\` is a \`${other} task\`, so it does not ${does} a message.`
    : undefined;
}

const MESSAGES: ReadonlySet<string> = /* @__PURE__ */ new Set([
  'message',
  'multiple',
  'parallel-multiple',
]);

function badMessageEvent(e: BpmnEvent, does: 'send' | 'receive'): string | undefined {
  const throws = e.type === 'throw' || e.type === 'end';
  if (throws !== (does === 'send'))
    return `${capital(describe(e))} does not ${does} messages: it ${throws ? 'sends' : 'receives'} them.`;
  if (!MESSAGES.has(e.trigger))
    return `\`${e.id}\` has no message trigger: write \`${e.type} message ${e.id}\`.`;
  return e.triggerMembers !== undefined && !e.triggerMembers.includes('message')
    ? `The complete trigger members of \`${e.id}\` contain no message, so it cannot ${does} one.`
    : undefined;
}

function warnUnverifiedMembers(
  f: BpmnFlow,
  byId: ById,
  invalidMembers: ReadonlySet<string>,
  range: Range,
  d: Diagnostics
): void {
  for (const id of [f.source, f.target]) {
    const e = byId.get(id)!;
    if (
      e.kind === 'event' &&
      e.trigger !== 'message' &&
      e.triggerMembers === undefined &&
      !invalidMembers.has(id)
    )
      d.warning(
        codes.BPMN_INCOMPLETE,
        `The trigger members of \`${id}\` were not supplied; message membership is unverified.`,
        range
      );
  }
}

function badAssociation(a: BpmnElement, b: BpmnElement): string | undefined {
  if (a.kind === 'artifact' || b.kind === 'artifact') return undefined;
  if (a.kind !== 'event' || a.type !== 'boundary' || a.trigger !== 'compensation')
    return 'An association joins an element to a note or a data object; between steps, use a sequence flow (`-->`).';
  return compensates(b)
    ? undefined
    : `A compensation event leads to an activity marked \`compensation\`: add that word after \`${b.id}\`.`;
}

function badLink(a: BpmnElement, b: BpmnElement): string | undefined {
  const [pool, conversation] = a.type === 'pool' ? [a, b] : [b, a];
  return pool.type === 'pool' && conversation.kind === 'conversation'
    ? undefined
    : 'A conversation link (`===`) joins a pool and a conversation.';
}
