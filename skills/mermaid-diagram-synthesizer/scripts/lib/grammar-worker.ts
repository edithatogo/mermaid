import { checkOperation } from './grammar-checks.js';
import { printReport } from './gate.js';
import type { GateOptions } from './gate.js';
import type { GrammarOperation } from './grammar-contracts.js';

let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) {
  input += String(chunk);
  if (input.length > 100_000) {
    throw new Error('Worker request exceeds 100 KB.');
  }
}
const request = JSON.parse(input) as {
  operation: GrammarOperation;
  options: GateOptions;
};
if (!['grammar', 'fuzz', 'isolation'].includes(request.operation)) {
  throw new Error('Unknown grammar operation.');
}
printReport(await checkOperation(request.operation, request.options));
