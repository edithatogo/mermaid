import type { ExternalDiagramDefinition } from '../../diagram-api/types.js';

const loader = () => import('./carepathDiagram.js');

export const carepath: ExternalDiagramDefinition = {
  id: 'carepath',
  detector: (source) => /^(\s|%%[^\n\r]*[\n\r])*carepath-beta(\s|%%|$)/.test(source),
  loader,
  prep: async (text, preprocess) => (await loader()).prep(text, preprocess),
};
