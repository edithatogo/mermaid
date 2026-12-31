#!/usr/bin/env -S node --import tsx
import { argumentsFor, isMain, optionsFrom, printReport } from './lib/gate.js';
import type { GateOptions } from './lib/gate.js';
import { superviseGrammar } from './lib/grammar-supervisor.js';

export function fuzzGrammar(options: GateOptions) {
  return superviseGrammar('fuzz', options);
}

if (isMain(import.meta.url)) {
  printReport(await fuzzGrammar(optionsFrom(argumentsFor())));
}
