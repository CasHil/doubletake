import { fileURLToPath } from 'node:url';
import { build } from './site.ts';

const out = fileURLToPath(new URL('dist', import.meta.url));
build(out);
console.log(`Built ${out}`);
