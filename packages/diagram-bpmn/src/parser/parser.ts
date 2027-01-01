/**
 * BPMN parser: recursive descent over the {@link lex} tokens, one statement a line. It produces
 * the {@link BpmnModel}, the AST, symbols, statement spans and diagnostics; it never throws.
 * Indentation says what is inside what. Once every line is read, `rules.ts` checks the flows
 * against the notation, since a flow may come before the elements it joins.
 */
import {
  ExpectedTable,
  inKindSet,
  isBlank,
  Kind,
  kindSet,
  ParseState,
  STOP,
  syncTo,
} from '@mermaid-js/core/parser-kit';
import type { ParseOptions, ParseResult, Range, TokenCursor } from '@mermaid-js/core/parser-kit';
import { checkDepth, checkLimit } from '@mermaid-js/core/limits';
import { finishDocument } from '@mermaid-js/shared/parser/document';
import { parsePreamble, tokenCursor } from '@mermaid-js/shared/parser/preamble';
import {
  accDescrValue,
  accTitleValue,
  isMarkdownString,
  stringValue,
  titleValue,
} from '@mermaid-js/shared/parser/common-values';
import * as codes from '../codes.ts';
import type {
  ActivityType,
  ArtifactType,
  BpmnElement,
  BpmnFlow,
  BpmnModel,
  ConversationType,
  FlowKind,
  GatewayType,
  Modifier,
  MultipleEventTrigger,
  Position,
  TaskType,
  Trigger,
} from '../model.ts';
import type { BpmnDocument, BpmnStatementNode } from './ast.ts';
import { lex } from './lexer.ts';
import { bindTriggerMembers } from './membership.ts';
import { describe, FLOW_MODIFIERS, MODIFIERS, REPEATS, TRIGGERS_AT } from './notation.ts';
import { checkPlacement } from './placement.ts';
import { checkRules, type Ranged } from './rules.ts';
import { BPMN_TRIVIA, T, WORDS } from './tokens.ts';

export interface BpmnParseOptions extends ParseOptions {
  readonly maxNodes?: number;
  readonly maxEdges?: number;
  /** How deep an element may be nested; one at the top is 0 deep. */
  readonly maxDepth?: number;
  /** Complete EventDefinition kinds by multiple-event id; repeated kinds denote distinct definitions. */
  readonly multipleEventTriggers?: Readonly<Record<string, readonly MultipleEventTrigger[]>>;
}

export type BpmnParseResult = ParseResult<BpmnModel, BpmnDocument>;

const ELEMENT = [
  T.Container,
  T.Position,
  T.Gateway,
  T.Activity,
  T.TaskType,
  T.EventWord,
  T.Artifact,
  T.Conversation,
];
const ARROW = [T.SequenceArrow, T.MessageArrow, T.AssociationArrow, T.LinkLine];
const TEXT = [T.Title, T.AccTitle, T.AccDescr];
const LINE_START = [...ELEMENT, T.Id, ...TEXT, Kind.Newline, Kind.EOF];
const LINE_END = [Kind.Newline, Kind.EOF];
const NAME = [T.Id, T.String];

const EXPECTED = new ExpectedTable([
  ['`bpmn` or `bpmn-beta`', [T.Header]],
  ['a direction (`LR`, `RL`, `TB` or `BT`)', [T.Direction]],
  ['`pool`, `lane` or `group`', [T.Container]],
  ['an event (`start`, `intermediate`, `throw`, `boundary` or `end`)', [T.Position]],
  ['a trigger such as `message` or `timer`', [T.Trigger]],
  ['a gateway (`xor`, `and`, `or`, `complex` or `event-gateway`)', [T.Gateway]],
  ['`task`, `subprocess`, `transaction` or `call`', [T.Activity]],
  ['a task type such as `user` or `service`', [T.TaskType]],
  ['`event subprocess`', [T.EventWord]],
  ['a data object or a `note`', [T.Artifact]],
  ['`conversation` or `sub-conversation`', [T.Conversation]],
  ['a marker such as `loop` or `default`', [T.Modifier]],
  ['`over`', [T.Over]],
  ['an id', [T.Id]],
  ['a label in quotes', [T.String]],
  ['a state in brackets', [T.State]],
  ['`,`', [T.Comma]],
  ['a flow (`-->`, `-.->`, `...`, `..>` or `===`)', ARROW],
  ['`title`, `accTitle:` or `accDescr`', TEXT],
  ['a line break', [Kind.Newline]],
  ['the end of the text', [Kind.EOF]],
]);

/** An arrow that does not read: most often its label has no space beside it. */
const ARROW_HINT =
  'This is no flow; write `a --> b`, or with a label `a -- label --> b`, spaces round it.';

const BOUNDARY = kindSet(Kind.Newline);
const FOLLOW = kindSet(...ARROW, T.Comma, T.String);
/** Kinds that hold a modifier's text: `message` and others are triggers too. */
const MODIFIER_WORDS = kindSet(T.Modifier, T.Trigger);
/** Which ends of an association have an arrowhead. */
const ASSOCIATIONS: Readonly<Record<string, NonNullable<BpmnFlow['arrows']>>> = {
  '...': 'none',
  '..>': 'target',
  '<..>': 'both',
};

/** Parse a BPMN diagram. Never throws: problems are diagnostics. */
export function parseBpmn(src: string, options: BpmnParseOptions = {}): BpmnParseResult {
  return new BpmnParser(src, options).parse();
}

/** An element whose block is open, with its indent. */
interface Open {
  readonly indent: number;
  readonly element: BpmnElement;
}

type Shape =
  | { readonly kind: 'container'; readonly type: 'pool' | 'lane' | 'group' }
  | { readonly kind: 'event'; readonly type: Position; readonly trigger: Trigger }
  | { readonly kind: 'activity'; readonly type: ActivityType; readonly task?: TaskType }
  | { readonly kind: 'gateway'; readonly type: GatewayType }
  | { readonly kind: 'artifact'; readonly type: ArtifactType }
  | { readonly kind: 'conversation'; readonly type: ConversationType };

class BpmnParser {
  private readonly st = new ParseState();
  private readonly c: TokenCursor;
  private readonly pre;
  private readonly probe;
  private readonly tokens;
  private readonly elements: Ranged<BpmnElement>[] = [];
  private readonly flows: Ranged<BpmnFlow>[] = [];
  private readonly byId = new Map<string, BpmnElement>();
  private readonly children: BpmnStatementNode[] = [];
  private readonly counts = new Map<string, number>();
  private readonly open: Open[] = [];
  /** The `over` members, checked once every element is known. */
  private readonly members: { readonly id: string; readonly range: Range }[] = [];
  /** How deep each element is nested. */
  private readonly depths: { readonly depth: number; readonly range: Range }[] = [];
  private direction: BpmnModel['direction'] = 'LR';
  private title: string | undefined;
  private accTitle = '';
  private accDescr = '';

  constructor(
    private readonly src: string,
    private readonly options: BpmnParseOptions
  ) {
    const { pre, probe } = parsePreamble(src, options, this.st, FOLLOW);
    this.pre = pre;
    this.probe = probe;
    this.title = pre.frontMatter?.title;
    const directives = pre.directives.map((d) => d.range);
    this.tokens = lex(src, pre.bodyStart, directives, probe);
    this.c = tokenCursor(this.tokens, probe, BPMN_TRIVIA);
  }

  parse(): BpmnParseResult {
    this.statement(() => this.header());
    for (;;) {
      this.c.tested(LINE_START);
      if (this.c.at(Kind.EOF)) break;
      if (this.c.eat(Kind.Newline)) continue;
      this.statement(() => this.line());
    }
    checkDepth(this.st.diagnostics, this.depths, this.options.maxDepth);
    const { elements: bound, invalidMembers } = bindTriggerMembers(
      this.elements,
      this.options.multipleEventTriggers,
      { start: this.src.length, end: this.src.length },
      this.st.diagnostics
    );
    const elements = bound.map((entry, index) => {
      const { item, range } = entry;
      const valid = checkPlacement(item, this.byId, range, this.st.diagnostics);
      if (!valid && item.kind === 'event' && item.triggerMembers !== undefined) {
        invalidMembers.add(item.id);
        // Binding preserves element order; discard only the supplied members.
        return this.elements[index]!;
      }
      return entry;
    });
    checkRules(elements, this.flows, this.members, invalidMembers, this.st.diagnostics);
    this.st.diagnostics.list.sort((a, b) => a.range.start - b.range.start);
    const model: BpmnModel = {
      ...(this.title === undefined ? {} : { title: this.title }),
      accTitle: this.accTitle,
      accDescr: this.accDescr,
      direction: this.direction,
      elements: elements.map((e) => e.item),
      flows: this.flows.map((f) => f.item),
    };
    const doc = { start: this.pre.bodyStart, end: this.src.length, children: this.children };
    return finishDocument(this.st, model, doc, this.tokens, this.options, this.probe);
  }

  // ---- errors and recovery ------------------------------------------------------------

  private statement(rule: () => void): void {
    try {
      rule();
    } catch (error) {
      if (error !== STOP) throw error;
      syncTo(this.c, BOUNDARY);
    }
    // The break that ends a line is part of it: only after it can another statement start.
    this.c.eat(Kind.Newline);
  }

  private fail(want: readonly number[]): never {
    const { c, st } = this;
    c.tested(want);
    if (c.at(Kind.Error) && this.src[c.start] === '"')
      st.diagnostics.error('UNCLOSED_LABEL', 'This label has no closing `"`.', c.range);
    else if (c.at(Kind.Error) && this.src[c.start] === '-')
      st.diagnostics.error('UNEXPECTED', ARROW_HINT, c.range);
    else if (want.includes(T.Id) && WORDS.has(c.text)) this.keywordAsId();
    else
      st.diagnostics.unexpected('UNEXPECTED', c.range, EXPECTED.names(want), EXPECTED.name(c.kind));
    throw STOP;
  }

  private keywordAsId(): void {
    this.st.diagnostics.error(
      'UNEXPECTED',
      `Expected an id, but \`${this.c.text}\` is a BPMN keyword; use another id, such as \`${this.c.text}1\`.`,
      this.c.range
    );
  }

  private in(kinds: readonly number[]): boolean {
    this.c.tested(kinds);
    return kinds.includes(this.c.kind);
  }

  private take(): string {
    const text = this.c.text;
    this.c.next();
    return text;
  }

  private endOfLine(want: readonly number[] = []): void {
    if (!this.in(LINE_END)) this.fail([...want, ...LINE_END]);
  }

  // ---- rules --------------------------------------------------------------------------

  /** `bpmn [LR]` */
  private header(): void {
    while (this.c.at(Kind.Newline)) this.c.next();
    if (!this.in([T.Header])) this.fail([T.Header]);
    this.c.next();
    if (this.in([T.Direction])) {
      const word = this.take();
      this.direction = word === 'TD' ? 'TB' : (word as BpmnModel['direction']);
    }
    this.endOfLine([T.Direction]);
  }

  private line(): void {
    const { kind } = this.c;
    if (kind === T.Id) this.flow();
    else if (TEXT.includes(kind as never)) this.text(kind);
    else if (ELEMENT.includes(kind as never)) this.element();
    else this.fail(LINE_START);
  }

  private text(kind: number): void {
    const range = this.c.range;
    const image = this.take();
    let type: 'Title' | 'AccTitle' | 'AccDescr';
    let text: string;
    if (kind === T.Title) {
      type = 'Title';
      this.title = text = titleValue(image);
    } else if (kind === T.AccTitle) {
      type = 'AccTitle';
      this.accTitle = text = accTitleValue(image);
    } else {
      type = 'AccDescr';
      this.accDescr = text = accDescrValue(image);
    }
    const id = this.st.ids.statement(type.charAt(0).toLowerCase() + type.slice(1));
    this.children.push({ id, type, range, text });
    this.st.statement(type, range);
    this.endOfLine();
  }

  /** The indentation of the line the current token starts; a tab in it is an error. */
  private indent(): number {
    const { start } = this.c;
    let from = start;
    while (from > 0 && isBlank(this.src.charCodeAt(from - 1))) from--;
    const tab = this.src.slice(from, start).indexOf('\t');
    if (tab >= 0)
      this.st.diagnostics.error(
        codes.BPMN_TAB,
        'Indent with spaces: a tab has no set width, so it cannot say what is inside what.',
        { start: from + tab, end: from + tab + 1 }
      );
    return start - from;
  }

  /** The words before the name: what the element is. */
  private shape(): Shape {
    const { kind } = this.c;
    const word = this.take();
    switch (kind) {
      case T.Container:
        return { kind: 'container', type: word as 'pool' };
      case T.Position:
        return { kind: 'event', type: word as Position, trigger: this.trigger(word as Position) };
      case T.Gateway:
        return { kind: 'gateway', type: word as GatewayType };
      case T.Artifact:
        return { kind: 'artifact', type: word as ArtifactType };
      case T.Conversation:
        return { kind: 'conversation', type: word as ConversationType };
      case T.EventWord:
        if (!this.in([T.Activity]) || this.c.text !== 'subprocess') this.fail([T.Activity]);
        this.c.next();
        return { kind: 'activity', type: 'event-subprocess' };
      case T.TaskType:
        if (!this.in([T.Activity]) || !/^(?:task|call)$/.test(this.c.text)) this.fail([T.Activity]);
        return {
          kind: 'activity',
          type: this.take() as ActivityType,
          task: word as TaskType,
        };
      default:
        if (word === 'call' && this.in([T.Conversation])) {
          this.c.next();
          return { kind: 'conversation', type: 'call-conversation' };
        }
        return { kind: 'activity', type: word as ActivityType };
    }
  }

  private trigger(position: Position): Trigger {
    if (!this.in([T.Trigger])) {
      if (position === 'intermediate' || position === 'boundary') this.noTrigger(position);
      return 'none';
    }
    const range = this.c.range;
    const trigger = this.take() as Trigger;
    const allowed = TRIGGERS_AT[position];
    if (allowed.includes(trigger)) return trigger;
    const where = Object.entries(TRIGGERS_AT)
      .filter(([, list]) => list.includes(trigger))
      .map(([p]) => `\`${p}\``);
    this.st.diagnostics.error(
      codes.BPMN_TRIGGER,
      `A \`${position}\` event cannot have the trigger \`${trigger}\`; it goes on ${where.join(', ')}.`,
      range,
      { expected: allowed.slice(0, 5).map((t) => `\`${t}\``) }
    );
    return trigger;
  }

  private noTrigger(position: Position): void {
    const hint =
      position === 'intermediate'
        ? 'an event that only marks a point in the flow is a `throw`'
        : 'say what it reacts to, as in `boundary timer`';
    this.st.diagnostics.error(
      codes.BPMN_TRIGGER,
      `A \`${position}\` event needs a trigger; ${hint}.`,
      this.c.range
    );
  }

  /** `user task t1 "Check" loop` */
  private element(): void {
    const { c } = this;
    const start = c.start;
    const indent = this.indent();
    const first = c.pos;
    const shape = this.shape();
    const keyword = this.src.slice(start, c.tokens.end[Math.max(first, c.pos - 1)]).split(/\s/)[0]!;
    const named = this.in([T.Id]);
    if (!this.in([...NAME, ...LINE_END, T.Modifier, T.Over])) this.fail(NAME);
    const nameRange = named ? c.range : { start, end: start + keyword.length };
    const id = named ? this.take() : this.unnamed(shape.type);
    const label = this.in([T.String]) ? labelValue(this.take()) : { label: '' };
    const state =
      shape.kind === 'artifact' && this.in([T.State]) ? this.take().slice(1, -1).trim() : undefined;
    const parent = this.parentAt(indent);
    const base = {
      id,
      ast: this.st.ids.node(id),
      ...label,
      ...(parent ? { parent: parent.id } : {}),
    };
    const words = this.modifierWords();
    const over = shape.kind === 'container' && shape.type === 'group' ? this.over() : [];
    const element = {
      ...base,
      ...shape,
      modifiers: words.map((m) => m.word),
      ...(state ? { state } : {}),
      ...(over.length > 0 ? { over } : {}),
    } as BpmnElement;
    this.checkModifiers(element, words);
    const range = { start, end: c.tokens.end[this.lastRead(first)] ?? start };
    this.define(element, nameRange, range, keyword);
    this.depths.push({ depth: this.open.length, range });
    this.open.push({ indent, element });
    this.endOfLine();
  }

  /** The index of the last significant token before the cursor. */
  private lastRead(first: number): number {
    let j = this.c.pos - 1;
    while (j > first && inKindSet(BPMN_TRIVIA, this.c.tokens.kind[j] ?? 0)) j--;
    return j;
  }

  /** An id for an element without one: its keyword and how many of them came before. */
  private unnamed(type: string): string {
    const n = (this.counts.get(type) ?? 0) + 1;
    this.counts.set(type, n);
    return `${type}-${n}`;
  }

  /** The element whose block a line indented by `indent` is in; closes the deeper ones. */
  private parentAt(indent: number): BpmnElement | undefined {
    while (this.open.length > 0 && this.open.at(-1)!.indent >= indent) this.open.pop();
    return this.open.at(-1)?.element;
  }

  private modifierWords(): { word: Modifier; range: Range }[] {
    const out: { word: Modifier; range: Range }[] = [];
    this.c.tested([T.Modifier]);
    while (inKindSet(MODIFIER_WORDS, this.c.kind)) {
      const range = this.c.range;
      out.push({ word: this.take() as Modifier, range });
    }
    return out;
  }

  private checkModifiers(e: BpmnElement, words: readonly { word: Modifier; range: Range }[]): void {
    const allowed = MODIFIERS[e.type] ?? [];
    let repeat: Modifier | undefined;
    for (const { word, range } of words) {
      if (!allowed.includes(word)) this.badModifier(describe(e), word, allowed, range);
      else if (REPEATS.includes(word)) {
        if (repeat !== undefined)
          this.st.diagnostics.error(
            codes.BPMN_MODIFIER,
            `An activity repeats in one way: it is \`${repeat}\` already.`,
            range
          );
        repeat = word;
      }
    }
  }

  private badModifier(
    what: string,
    word: string,
    allowed: readonly Modifier[],
    range: Range
  ): void {
    const list = allowed.map((m) => `\`${m}\``);
    const takes = list.length > 0 ? `it takes ${list.join(', ')}` : 'it takes no such words';
    this.st.diagnostics.error(
      codes.BPMN_MODIFIER,
      `\`${word}\` does not go on ${what}; ${takes}.`,
      range
    );
  }

  /** `over t1, t2`: the members of a group that spans lanes or pools. */
  private over(): string[] {
    const out: string[] = [];
    if (!this.in([T.Over])) return out;
    this.c.next();
    do {
      if (!this.in([T.Id])) this.fail([T.Id]);
      const range = this.c.range;
      const id = this.take();
      out.push(id);
      this.members.push({ id, range });
      this.st.symbol(id, 'element', range, 'ref');
    } while (this.in([T.Comma]) && this.c.eat(T.Comma));
    return out;
  }

  private define(e: BpmnElement, name: Range, range: Range, keyword: string): void {
    if (this.byId.has(e.id))
      this.st.diagnostics.error(
        codes.BPMN_DUPLICATE_ID,
        `The id \`${e.id}\` is used already; give this element another.`,
        name
      );
    else this.byId.set(e.id, e);
    this.st.symbol(e.id, 'element', name, 'def');
    this.elements.push({ item: e, range });
    const { maxNodes } = this.options;
    checkLimit(this.st.diagnostics, 'maxNodes', this.elements.length, maxNodes, 'elements', range);
    this.children.push({
      id: e.ast,
      type: 'Element',
      range,
      keyword,
      name: e.id,
      label: e.label,
    });
    this.st.statement('element', range);
  }

  /** `a --> b --> c`, `gw -- yes --> t default` */
  private flow(): void {
    const { c } = this;
    let from = this.end();
    const read: Ranged<BpmnFlow>[] = [];
    do {
      if (!this.in(ARROW)) this.fail(ARROW);
      const { kind } = c;
      const arrow = this.take();
      if (!this.in([T.Id])) this.fail([T.Id]);
      const to = this.end();
      const range = { start: from.range.start, end: to.range.end };
      read.push({ item: this.flowOf(kind, arrow, from.id, to.id), range });
      from = to;
    } while (this.in(ARROW));
    const words = this.modifierWords();
    if (words.length > 0) this.flowModifiers(read, words);
    for (const f of read) this.addFlow(f);
    this.endOfLine(ARROW);
  }

  private end(): { id: string; range: Range } {
    const range = this.c.range;
    const id = this.take();
    this.st.symbol(id, 'element', range, 'ref');
    return { id, range };
  }

  private flowOf(token: number, arrow: string, source: string, target: string): BpmnFlow {
    const id = this.st.ids.edge(source, target);
    const base = { id, ast: id, source, target, ...arrowLabel(arrow), modifiers: [] };
    if (token === T.SequenceArrow) return { ...base, kind: 'sequence' };
    if (token === T.MessageArrow) return { ...base, kind: 'message' };
    if (token === T.LinkLine) return { ...base, kind: 'conversation-link' };
    return { ...base, kind: 'association', arrows: ASSOCIATIONS[arrow] ?? 'both' };
  }

  private flowModifiers(
    read: Ranged<BpmnFlow>[],
    words: readonly { word: Modifier; range: Range }[]
  ): void {
    if (read.length > 1) {
      this.st.diagnostics.error(
        codes.BPMN_MODIFIER,
        `\`${words[0]!.word}\` belongs to one flow; write that flow on a line of its own.`,
        words[0]!.range
      );
      return;
    }
    const { item, range } = read[0]!;
    const allowed = FLOW_MODIFIERS[item.kind];
    const kept: Modifier[] = [];
    for (const { word, range: at } of words) {
      if (allowed.includes(word) && kept.length === 0) kept.push(word);
      else
        this.badModifier(
          kept.length > 0 ? 'this flow too' : flowName(item.kind),
          word,
          allowed,
          at
        );
    }
    read[0] = { item: { ...item, modifiers: kept }, range };
  }

  private addFlow(f: Ranged<BpmnFlow>): void {
    this.flows.push(f);
    const { item, range } = f;
    const { maxEdges } = this.options;
    checkLimit(this.st.diagnostics, 'maxEdges', this.flows.length, maxEdges, 'flows', range);
    this.children.push({ id: item.ast, type: 'Flow', range, from: item.source, to: item.target });
    this.st.statement('flow', range);
  }
}

const FLOW_NAMES: Readonly<Record<FlowKind, string>> = {
  sequence: 'a sequence flow',
  message: 'a message flow',
  association: 'an association',
  'conversation-link': 'a conversation link',
};

const flowName = (kind: FlowKind): string => FLOW_NAMES[kind];

type Label = Pick<BpmnFlow, 'label' | 'markdown'>;

/** The text of a label in quotes; a markdown string is marked as one, without its backticks. */
function labelValue(image: string): Label {
  const label = stringValue(image);
  return isMarkdownString(image) ? { label: label.slice(1, -1), markdown: true } : { label };
}

/** The text inside `-- text -->` or `-. text .->`, without its quotes. */
function arrowLabel(arrow: string): Label {
  if (arrow.length <= 4) return { label: '' };
  const text = arrow.slice(2, arrow.endsWith('.->') ? -4 : -3).trim();
  return /^"(?:[^"\\]|\\.)*"$/.test(text) ? labelValue(text) : { label: text };
}
