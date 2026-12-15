import {createHash} from 'node:crypto';
import {copyFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const [base,artifact]=process.argv.slice(2);
const source='source';
const assets='src/iceo/language-models';
mkdirSync(join(source,assets),{recursive:true});
const changes=[
 ['field-language-glotlid.ts','src/iceo/field-language-glotlid.ts'],
 ['field-language-expanded.ts','src/iceo/field-language-expanded.ts'],
 ['glot-language.test.mjs','tests/glot-language.test.mjs']
];
for(const [from,to] of changes)copyFileSync(join(base,from),join(source,to));
copyFileSync(join(base,'qa-field-language.test.mjs'),'tests/qa-field-language.test.mjs');
const assetChanges=[
 ['glot-full-quantized.ftz',assets+'/glotlid-v4.ftz'],
 ['LICENSE',assets+'/LICENSE'],
 ['README.txt',assets+'/PROVENANCE.txt']
];
for(const [from,to] of assetChanges)copyFileSync(join(artifact,from),join(source,to));
const configPath='vercel.public.json';
const config=JSON.parse(readFileSync(join(source,configPath),'utf8'));
const previous=config.functions['api/news-page.ts'].includeFiles;
const models=previous.slice(0,-1)+','+assets+'/**}';
for(const route of ['api/news-page.ts','api/news-translate.ts','api/iceo-refresh.ts'])config.functions[route].includeFiles=models;
writeFileSync(join(source,configPath),JSON.stringify(config,null,2)+'\n');
const manifestPath=join(source,'RELEASE-0.9.46.json');
const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
for(const file of [...changes.map(([,to])=>to),...assetChanges.map(([,to])=>to),configPath])
 manifest.files[file]=createHash('sha256').update(readFileSync(join(source,file))).digest('hex');
manifest.files=Object.fromEntries(Object.entries(manifest.files).sort(([a],[b])=>a<b?-1:a>b?1:0));
writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
