import type { ExternalDiagramDefinition } from '../../diagram-api/types.js';

const id = 'carepath';

export const carepath: ExternalDiagramDefinition = {
  id,
  literalText: true,
  detector(text) {
    return /^(?:[\t ]*(?:%%[^\n\r]*)?[\n\r])*[\t ]*carepath-beta[\t ]*(?:%%|[\n\r]|$)/.test(text);
  },
  async loader() {
    return { id, diagram: (await import('./carepathDiagram.js')).diagram };
  },
};
export { carepath as default };
