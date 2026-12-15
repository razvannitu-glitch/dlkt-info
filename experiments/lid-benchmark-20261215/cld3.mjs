import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
const [directory, packageDir] = process.argv.slice(2);
const require = createRequire(join(packageDir, 'package.json'));
const imported = await import(pathToFileURL(require.resolve('cld3-asm')).href);
const loadModule = imported.loadModule ?? imported.default?.loadModule;
if (typeof loadModule !== 'function') throw new Error('CLD3 package API mismatch');
const start = performance.now();
const factory = await loadModule({timeout: 30000});
const detector = factory.create(0, 4096);
const samples = JSON.parse(readFileSync(join(directory, 'samples.json'), 'utf8'));
const output = {};
try {
 for (const row of samples) {
  if (Buffer.byteLength(row.text, 'utf8') > 4096) throw new Error('Unsafe input length');
  const result = detector.findLanguage(row.text);
  const reliable = result.is_reliable ?? result.isReliable;
  if (typeof result.language !== 'string' || typeof result.probability !== 'number' || typeof reliable !== 'boolean') throw new Error(`Unexpected CLD3 result keys: ${Object.keys(result).join(',')}`);
  output[row.key] = {lang: result.language, score: result.probability, reliable};
 }
} finally { detector.dispose(); }
writeFileSync(join(directory,'cld3.json'),JSON.stringify(output));
console.log('CLD3_RESOURCE', JSON.stringify({version:'4.0.0', seconds:(performance.now()-start)/1000, peakRssKiB:process.resourceUsage().maxRSS}));
