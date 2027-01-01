import type { ExternalDiagramDefinition } from '../../diagram-api/types.js';

const load = () => import('./carepathDiagram.js');

export const carepath: ExternalDiagramDefinition = {
  id: 'carepath',
  detector(source) {
    return /^(\s|%%[^\n\r]*[\n\r])*carepath-beta[\t ]*(%%|[\n\r]|$)/.test(source);
  },
  loader: load,
  async prep(text, preprocess) {
    return (await load()).prep(text, preprocess);
  },
};
