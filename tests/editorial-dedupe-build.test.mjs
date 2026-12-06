import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('dedupe operator is opt-in and restricted to the compiled production-attested build',()=>{
 const bootstrap=readFileSync(new URL('../bootstrap.mjs',import.meta.url),'utf8');
 const production=bootstrap.indexOf('await attestProduction(manifest)');
 const verified=bootstrap.indexOf('copyVerifiedSource(source, stage, pin)');
 const compile=bootstrap.indexOf("execFileSync('npm', ['run', 'build']");
 const guard=bootstrap.indexOf("if (args[0] !== '--local' && process.env.DLKT_INFO_TRANSLATION_DEDUPE_ENABLED === '1')");
 const start=bootstrap.indexOf('await activateEditorialArticleDedupeFromLive({...process.env})',guard);
 const receipt=bootstrap.indexOf("receipt?.state !== 'verified'",start);
 const marker=bootstrap.indexOf('DLKT_TRANSLATION_DEDUPE_VERIFIED',receipt);
 const release=bootstrap.indexOf('const {preparePublicRelease}',marker);
 assert.ok(production>0&&verified>production&&compile>verified&&guard>compile&&start>guard&&receipt>start&&marker>receipt&&release>marker);
 assert.match(bootstrap.slice(guard,release),/join\(stage, '\.build', 'src', 'iceo', 'editorial-translation-cutover-operator\.js'\)/u);
 assert.equal(bootstrap.split('await activateEditorialArticleDedupeFromLive(').length,2);
});
