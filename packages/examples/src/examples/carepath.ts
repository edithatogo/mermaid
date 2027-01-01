import type { DiagramMetadata } from '../types.js';

export default {
  id: 'carepath',
  name: 'Carepath Diagram',
  description: 'Visualize supplied steps and labelled directed transitions',
  examples: [
    {
      title: 'Labelled Steps',
      isDefault: true,
      code: `carepath-beta
title: "Synthetic directed graph"
accTitle: "Two labelled steps"
accDescr: "Alpha leads to Beta through a supplied transition."
step alpha "Alpha"
step beta "Beta"
alpha --> beta "Next"`,
    },
    {
      title: 'Cycles and Parallel Transitions',
      code: `carepath-beta
title: "Synthetic graph features"
accTitle: "Cycles and parallel transitions"
accDescr: "Two steps with parallel transitions, a return transition, and a self-loop."
step alpha "Alpha"
step beta "Beta"
alpha --> beta "First"
alpha --> beta "Second"
beta --> alpha "Return"
beta --> beta "Repeat"`,
    },
  ],
} satisfies DiagramMetadata;
