import { getConfig } from '../../config.js';
import type { MermaidConfig } from '../../config.type.js';
import type { DiagramDB } from '../../diagram-api/types.js';
import { sanitizeText } from '../common/common.js';
import type { CarepathModel } from './carepathTypes.js';

const emptyModel = (): CarepathModel => ({
  nodes: [],
  edges: [],
  title: '',
  accTitle: '',
  accDescr: '',
});

const sanitize = (text: string, config?: MermaidConfig): string =>
  text ? sanitizeText(text, config ?? getConfig()) : text;
const accessibleTitle = (text: string, config?: MermaidConfig): string =>
  sanitize(text, config).replace(/^\s+/g, '');
const accessibleDescription = (text: string, config?: MermaidConfig): string =>
  sanitize(text, config).replace(/\n\s+/g, '\n');

export class CarepathDb implements DiagramDB {
  readonly preserveCommentsWhenParsing = true;
  readonly preserveLiteralEntities = true;
  private model = emptyModel();

  clear(): void {
    this.model = emptyModel();
  }

  replaceModel(model: CarepathModel): void {
    // getConfig copies the full configuration; take one current copy per model.
    // Empty text already returns unchanged in the native sanitiser.
    const config = model.title || model.accTitle || model.accDescr ? getConfig() : undefined;
    // Evaluate the complete replacement before publishing any state.
    this.model = {
      nodes: model.nodes.map(({ id, label }) => ({ id, label })),
      edges: model.edges.map(({ source, target, label }) => ({ source, target, label })),
      title: sanitize(model.title, config),
      accTitle: accessibleTitle(model.accTitle, config),
      accDescr: accessibleDescription(model.accDescr, config),
    };
  }

  getNodes() {
    return this.model.nodes.map(({ id, label }) => ({ id, label }));
  }

  getEdges() {
    return this.model.edges.map(({ source, target, label }) => ({ source, target, label }));
  }

  snapshot() {
    return { ...this.model, nodes: this.getNodes(), edges: this.getEdges() };
  }

  setDiagramTitle(title: string): void {
    this.model.title = sanitize(title);
  }

  getDiagramTitle(): string {
    return this.model.title;
  }

  setAccTitle(title: string): void {
    this.model.accTitle = accessibleTitle(title);
  }

  getAccTitle(): string {
    return this.model.accTitle;
  }

  setAccDescription(description: string): void {
    this.model.accDescr = accessibleDescription(description);
  }

  getAccDescription(): string {
    return this.model.accDescr;
  }
}
