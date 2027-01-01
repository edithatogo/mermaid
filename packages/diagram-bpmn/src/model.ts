/**
 * The BPMN model (spec #9252): what the parser produces and the layout and the renderer read.
 * Plain data (R-ARCH-7). Its scope is the notation of BPMN 2.0.2 "Process Modeling Conformance":
 * process, collaboration and conversation diagrams.
 */
import type { Dir } from '@mermaid-js/core/layout';

export type Position = 'start' | 'intermediate' | 'throw' | 'boundary' | 'end';

export type Trigger =
  | 'none'
  | 'message'
  | 'timer'
  | 'error'
  | 'escalation'
  | 'cancel'
  | 'compensation'
  | 'conditional'
  | 'link'
  | 'signal'
  | 'terminate'
  | 'multiple'
  | 'parallel-multiple';

/** Atomic trigger kinds supported by the explicit multiple-event membership profile. */
export type MultipleEventTrigger =
  | 'message'
  | 'timer'
  | 'conditional'
  | 'signal'
  | 'error'
  | 'escalation';

export type TaskType = 'user' | 'service' | 'receive' | 'send' | 'manual' | 'script' | 'rule';

export type GatewayType = 'xor' | 'and' | 'or' | 'complex' | 'event-gateway';

export type ActivityType = 'task' | 'subprocess' | 'transaction' | 'event-subprocess' | 'call';

export type ArtifactType =
  | 'data'
  | 'data-input'
  | 'data-output'
  | 'data-collection'
  | 'data-store'
  | 'note';

export type ConversationType = 'conversation' | 'sub-conversation' | 'call-conversation';

/** The markers an activity draws at its bottom, and the switches of other elements. */
export type Modifier =
  | 'loop'
  | 'multi-instance'
  | 'multi-instance-sequential'
  | 'ad-hoc'
  | 'compensation'
  | 'non-interrupting'
  | 'instantiate'
  | 'parallel'
  | 'default'
  | 'conditional'
  | 'message'
  | 'reply';

/** What every element has. */
export interface BpmnElementBase {
  readonly id: string;
  /** The AST id of its statement, written as `data-ast`. */
  readonly ast: string;
  readonly label: string;
  /** The label was a markdown string (`"`…`"`); it is kept without its backticks. */
  readonly markdown?: true;
  /** The id of the element whose indented block it is in; absent at the top. */
  readonly parent?: string;
  readonly modifiers: readonly Modifier[];
}

export interface BpmnContainer extends BpmnElementBase {
  readonly kind: 'container';
  readonly type: 'pool' | 'lane' | 'group';
  /** The members a group names after `over`, beside those in its block. */
  readonly over?: readonly string[];
}

export interface BpmnEvent extends BpmnElementBase {
  readonly kind: 'event';
  readonly type: Position;
  readonly trigger: Trigger;
  /** Complete caller-supplied EventDefinition kinds; absent means membership is unspecified. */
  readonly triggerMembers?: readonly MultipleEventTrigger[];
}

export interface BpmnActivity extends BpmnElementBase {
  readonly kind: 'activity';
  readonly type: ActivityType;
  /** Of a task, or of the global task a call activity calls. */
  readonly task?: TaskType;
}

export interface BpmnGateway extends BpmnElementBase {
  readonly kind: 'gateway';
  readonly type: GatewayType;
}

export interface BpmnArtifact extends BpmnElementBase {
  readonly kind: 'artifact';
  readonly type: ArtifactType;
  /** The state of a data object, drawn as `[state]` under its name. */
  readonly state?: string;
}

export interface BpmnConversation extends BpmnElementBase {
  readonly kind: 'conversation';
  readonly type: ConversationType;
}

export type BpmnElement =
  | BpmnContainer
  | BpmnEvent
  | BpmnActivity
  | BpmnGateway
  | BpmnArtifact
  | BpmnConversation;

export type FlowKind = 'sequence' | 'message' | 'association' | 'conversation-link';

export interface BpmnFlow {
  readonly id: string;
  readonly ast: string;
  readonly kind: FlowKind;
  readonly source: string;
  readonly target: string;
  readonly label: string;
  readonly markdown?: true;
  /** Which ends of an association carry an arrowhead. */
  readonly arrows?: 'none' | 'target' | 'both';
  readonly modifiers: readonly Modifier[];
}

export interface BpmnModel {
  readonly title?: string;
  readonly accTitle: string;
  readonly accDescr: string;
  readonly direction: Dir;
  /** In source order: an element comes after the one whose block it is in. */
  readonly elements: readonly BpmnElement[];
  readonly flows: readonly BpmnFlow[];
}
