#!/usr/bin/env -S node --import tsx
import { argumentsFor, isMain, optionsFrom, printReport } from './lib/gate.js';
import type { GateOptions } from './lib/gate.js';
import { superviseGrammar } from './lib/grammar-supervisor.js';

export function verifyGrammar(options: GateOptions) {
  return superviseGrammar('grammar', options);
}

if (isMain(import.meta.url)) {
  printReport(await verifyGrammar(optionsFrom(argumentsFor())));
}
