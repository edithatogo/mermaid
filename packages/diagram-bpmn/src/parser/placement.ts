/** What may be inside what (BPMN 2.0.2 §7.6 and §10.5), and what an event's place asks of it. */
import type { Diagnostics, Range } from '@mermaid-js/core/parser-kit';
import * as codes from '../codes.ts';
import type { BpmnElement, BpmnEvent } from '../model.ts';
import { ALWAYS_INTERRUPTS, describe, EVENT_SUBPROCESS_ONLY } from './notation.ts';
import { isSubprocess, parentOf, processOf, type ById } from './structure.ts';

export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Checks where `e` stands and, when it stands well, what that means for an event. */
export function checkPlacement(e: BpmnElement, byId: ById, range: Range, d: Diagnostics): boolean {
  let valid = true;
  const why = misplaced(e, parentOf(e, byId));
  if (why !== undefined) {
    d.error(codes.BPMN_CONTAINMENT, why, range);
    valid = false;
  } else if (e.kind === 'event') {
    const events = [e, ...(e.triggerMembers ?? []).map((trigger) => ({ ...e, trigger }))];
    const process = processOf(e, byId);
    const broken = new Set(
      events.flatMap((event) => [interrupts(event), starts(event, process), cancels(event, byId)])
    );
    for (const message of broken)
      if (message !== undefined) {
        d.error(codes.BPMN_TRIGGER, message, range);
        valid = false;
      }
  }
  return valid;
}

type Parent = BpmnElement | undefined;

/** The elements with a place of their own: why `parent` is not it. */
const PLACES: Readonly<Record<string, (parent: Parent) => string | undefined>> = {
  boundary: (parent) =>
    parent?.kind === 'activity' && parent.type !== 'event-subprocess'
      ? undefined
      : 'A boundary event sits on an activity: indent it under a task, a sub-process or a call.',
  pool: (parent) => parent && 'A pool is not inside anything: remove its indentation.',
  lane: (parent) =>
    !parent || parent.type === 'pool' || parent.type === 'lane' || isSubprocess(parent)
      ? undefined
      : 'A lane goes at the top, in a pool, in a sub-process or in another lane.',
};

function misplaced(e: BpmnElement, parent: Parent): string | undefined {
  const place = PLACES[e.type];
  if (place) return place(parent);
  if (!parent) return undefined;
  if (e.kind === 'conversation')
    return 'A conversation joins pools, so it goes outside them: remove its indentation.';
  if (parent.kind === 'container' || isSubprocess(parent)) return undefined;
  return `${capital(describe(e))} cannot be inside ${describe(parent)}: only a pool, a lane, a group or a sub-process holds elements.`;
}

const goesOn = (e: BpmnEvent): boolean => e.modifiers.includes('non-interrupting');

function interrupts(e: BpmnEvent): string | undefined {
  return goesOn(e) && ALWAYS_INTERRUPTS.has(e.trigger)
    ? `A \`${e.trigger}\` event always interrupts its activity, so it cannot be \`non-interrupting\`.`
    : undefined;
}

/** What a start event may be depends on how its process begins. */
function starts(e: BpmnEvent, process: Parent): string | undefined {
  if (e.type !== 'start') return undefined;
  if (process?.type === 'event-subprocess')
    return e.trigger === 'none'
      ? 'The start event of an event sub-process needs a trigger, such as `start timer`.'
      : undefined;
  if (goesOn(e)) return 'Only the start event of an `event subprocess` can be `non-interrupting`.';
  if (EVENT_SUBPROCESS_ONLY.has(e.trigger))
    return `A \`start ${e.trigger}\` event goes only in an \`event subprocess\`.`;
  return isSubprocess(process) && e.trigger !== 'none'
    ? 'A sub-process is started by the flow into it, so its start event has no trigger.'
    : undefined;
}

/** `cancel` belongs to a transaction: on its border, or at an end inside it. */
function cancels(e: BpmnEvent, byId: ById): string | undefined {
  if (e.trigger !== 'cancel') return undefined;
  const onBorder = e.type === 'boundary';
  const holder = onBorder ? parentOf(e, byId) : processOf(e, byId);
  return holder?.type === 'transaction'
    ? undefined
    : `A \`cancel\` event belongs to a \`transaction\`: put it ${onBorder ? 'on the border of' : 'inside'} one.`;
}
