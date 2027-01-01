import type { DiagramMetadata } from '../types.js';

// cspell:words Équipe Καλημέρα Éléments

export default {
  id: 'carepath',
  name: 'Carepath Diagram',
  description: 'Synthetic directed graphs with supplied steps and labelled transitions',
  examples: [
    {
      title: 'Synthetic Report Review',
      isDefault: true,
      code: `carepath-beta
title: "Synthetic report review"
accTitle: "Report review graph"
accDescr: "Draft connects to reference checking; reference checking connects to archiving."
step draft "Draft report"
step check "Check references"
step archive "Archive report"
draft --> check "Ready"
check --> archive "Complete"`,
    },
    {
      title: 'Multilingual Handover',
      code: `carepath-beta
title: "Synthetic multilingual handover\\nRésumé — 東京"
accTitle: "Multilingual engineering handover"
accDescr: "Preparation connects to independent review, with long multilingual labels on the steps and transition."
step prepare "Prepare the complete résumé for the regional engineering team\\nÉquipe de Lyon — 東京 🧭"
step review "Review the multilingual appendix and the supplied measurements\\n確認 — Καλημέρα"
prepare --> review "Share the complete supporting material for independent review\\nÉléments joints — 資料"`,
    },
    {
      title: 'Feedback and Independent Steps',
      code: `carepath-beta
title: "Synthetic review feedback"
accTitle: "Review graph with feedback and an independent record"
accDescr: "Draft has two separate transitions to check. Check can return to draft, loop to itself, or reach archive. The independent record has no transitions."
step draft "Draft"
step check "Check"
step archive "Archive"
step detached "Independent record"
draft --> check "First review"
draft --> check "Second review"
check --> draft "Revise"
check --> check "Recheck"
check --> archive "Accept"`,
    },
    {
      title: 'Labelled Steps',
      code: `carepath-beta
title: "Synthetic directed graph"
accTitle: "Two labelled steps"
accDescr: "Alpha leads to Beta through a supplied transition."
step alpha "Alpha"
step beta "Beta"
alpha --> beta "Next"`,
    },
    {
      title: 'Two-step Cycles and Parallel Transitions',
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
