#!/usr/bin/env -S node --import tsx
import { argumentsFor, isMain, optionsFrom, printReport } from './lib/gate.js';
import type { GateOptions } from './lib/gate.js';
import { superviseGrammar } from './lib/grammar-supervisor.js';

export function verifyDbIsolation(options: GateOptions) {
  return superviseGrammar('isolation', options);
}

if (isMain(import.meta.url)) {
  printReport(await verifyDbIsolation(optionsFrom(argumentsFor())));
}
