import {execFileSync} from 'node:child_process';
import {cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {copyVerifiedSource, verifySource} from './lib/source-integrity.mjs';
import {attestProduction, PROJECT_ID} from './lib/production-attestation.mjs';
import {attestAudienceConnection} from './lib/audience-attestation.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const source = join(root, 'source');
const pin = JSON.parse(readFileSync(join(root, 'SOURCE-PIN.json'), 'utf8'));
const manifest = verifySource(source, pin);
const args = process.argv.slice(2);
if (args.length > 1 || args.some(arg => !['--check', '--local'].includes(arg))) throw new Error('BUILD_ARGUMENT');
const expectedConfig = JSON.parse(readFileSync(join(source, 'vercel.public.json'), 'utf8'));
expectedConfig.installCommand = 'npm ci --ignore-scripts --no-audit --no-fund';
if (JSON.stringify(JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))) !== JSON.stringify(expectedConfig)) throw new Error('PUBLIC_CONFIG_MISMATCH');
if (args[0] === '--check') {
  console.log(`DLKT_SOURCE_VERIFIED ${pin.sourceSha256}`);
} else {
  if (args[0] === '--local') {
    if (process.env.VERCEL === '1') throw new Error('LOCAL_BUILD_FORBIDDEN_ON_VERCEL');
  } else await attestProduction(manifest);
  if (!existsSync(join(root, 'node_modules', '.bin', 'tsc'))) throw new Error('DEPENDENCIES_REQUIRED_RUN_NPM_CI');
  const output = args[0] === '--local' ? join(root, '.dlkt-local-build') : root;
  if (existsSync(output) && (lstatSync(output).isSymbolicLink() || !lstatSync(output).isDirectory())) throw new Error('BUILD_OUTPUT_PATH');
  const stage = mkdtempSync(join(root, '.dlkt-build-'));
  try {
    copyVerifiedSource(source, stage, pin);
    symlinkSync(resolve(root, 'node_modules'), join(stage, 'node_modules'), 'dir');
    execFileSync('npm', ['run', 'build'], {cwd: stage, stdio: 'inherit'});
    // Build the release only after exercising the same staged reader and edition code shipped below.
    execFileSync(process.execPath, ['--test', 'tests/news-country-edition.test.mjs',
      'tests/news-event-geography.test.mjs', 'tests/news-home-continuation.test.mjs', 'tests/news-continuation.test.mjs',
      'tests/news-taxonomy-context.test.mjs', 'tests/newsroom-reader.test.mjs',
      'tests/knowledge-stream.test.mjs'], {cwd: stage, stdio: 'inherit'});
    if (args[0] !== '--local' && process.env.DLKT_INFO_AUDIENCE_CONNECTION_CHECK === '1') {
      const storage = await import(pathToFileURL(join(stage, '.build', 'src', 'audience', 'storage.js')).href);
      await attestAudienceConnection(process.env, storage);
      console.log('DLKT_AUDIENCE_CONNECTION_VERIFIED read-only operational readiness and snapshot');
    }
    if (args[0] !== '--local' && (process.env.DLKT_INFO_TRANSLATION_BOOTSTRAP_ENABLED !== undefined || process.env.DLKT_INFO_TRANSLATION_ROTATION_ENABLED !== undefined)) {
      const {initializeEditorialTranslation, rotateEditorialTranslation} = await import(pathToFileURL(join(stage, '.build', 'src', 'iceo', 'editorial-translation-bootstrap.js')).href);
      const {VercelBlobOperationalLedgerStorage} = await import(pathToFileURL(join(stage, '.build', 'src', 'operational-ledger', 'storage.js')).href);
      const createStorage = auth => new VercelBlobOperationalLedgerStorage(auth);
      const rotation = await rotateEditorialTranslation({...process.env}, createStorage);
      if (rotation !== null) console.log('DLKT_TRANSLATION_ROTATION_VERIFIED', JSON.stringify(rotation));
      else {
        const receipt = await initializeEditorialTranslation({...process.env}, createStorage);
        if (receipt !== null) console.log('DLKT_TRANSLATION_INITIALIZATION_VERIFIED', JSON.stringify(receipt));
      }
    }
    if (args[0] !== '--local' && process.env.DLKT_INFO_TRANSLATION_DEDUPE_ENABLED === '1') {
      const {activateEditorialArticleDedupeFromLive} = await import(pathToFileURL(join(stage, '.build', 'src', 'iceo', 'editorial-translation-cutover-operator.js')).href);
      const receipt = await activateEditorialArticleDedupeFromLive({...process.env});
      if (receipt?.state !== 'verified' || receipt.cutoverAt !== Number(process.env.DLKT_INFO_TRANSLATION_DEDUPE_CUTOVER_MS)
          || !/^[a-f0-9]{64}$/u.test(receipt.evidenceHash)) throw new Error('TRANSLATION_DEDUPE_READBACK_INVALID');
      console.log('DLKT_TRANSLATION_DEDUPE_VERIFIED', JSON.stringify(receipt));
    }
    const {preparePublicRelease} = await import(pathToFileURL(join(stage, 'scripts', 'prepare-public-release.mjs')).href);
    const release = preparePublicRelease(stage, {projectId: PROJECT_ID, build: true});
    const handlers = Object.keys(expectedConfig.functions).map(file => `/${file.replace(/\.ts$/u, '')}`).sort();
    if (JSON.stringify(release.api.slice().sort()) !== JSON.stringify(handlers)) throw new Error('PUBLIC_API_MISMATCH');
    mkdirSync(output, {recursive: true});
    for (const directory of ['api', 'src', 'public', 'public-launch', '.build']) {
      rmSync(join(output, directory), {recursive: true, force: true});
      cpSync(join(stage, directory), join(output, directory), {recursive: true});
    }
    for (const file of ['tsconfig.json', 'tsconfig.build.json']) cpSync(join(stage, file), join(output, file));
    if (output !== root) cpSync(join(root, 'vercel.json'), join(output, 'vercel.json'));
    verifySource(source, pin);
    console.log(`DLKT_PUBLIC_BUILD_VERIFIED ${pin.sourceSha256}`);
  } finally {
    rmSync(stage, {recursive: true, force: true});
  }
}
