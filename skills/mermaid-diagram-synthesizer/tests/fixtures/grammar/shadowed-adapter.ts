import { createToken } from 'chevrotain';
import adapter from './adapter.js';
const AnyWord = createToken({ name: 'AnyWord', pattern: /[a-z]+/ });
const Unreachable = createToken({ name: 'Unreachable', pattern: 'harness' });
export default { ...adapter, tokens: [AnyWord, Unreachable] };
