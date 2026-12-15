import {readFileSync,statSync,openSync,writeFileSync,fsyncSync,closeSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {prepareOwnEditorialDossier} from './prepare-reviewed-readings.mjs';
import {READING_CAPTURE_MAX_BYTES} from './reading-edition-capture.mjs';
import {OWN_PILOT_MAX_BODY_BYTES,ownEditorialDossierHash} from '../source/.build/src/iceo/own-editorial-pilot-contracts.js';

function readJson(path,max){
 const file=statSync(path);if(!file.isFile()||file.size>max)throw Error('Expected a bounded JSON file');
 return JSON.parse(readFileSync(path,'utf8'));
}
/** Offline authoring input only. This command cannot authorize or dispatch. */
export async function prepareOwnEditorialPilotFile(capturePath,factsPath,outputPath){
 const capture=readJson(capturePath,READING_CAPTURE_MAX_BYTES),facts=readJson(factsPath,OWN_PILOT_MAX_BODY_BYTES);
 const dossier=await prepareOwnEditorialDossier(capture,facts),body=JSON.stringify(dossier)+'\n';
 if(Buffer.byteLength(body)>OWN_PILOT_MAX_BODY_BYTES)throw Error('Dossier exceeds pilot byte limit');
 const descriptor=openSync(outputPath,'wx',0o600);
 try{writeFileSync(descriptor,body,{encoding:'utf8'});fsyncSync(descriptor);}finally{closeSync(descriptor);}
 return {status:'prepared-not-authorized',key:dossier.key,dossierSha256:ownEditorialDossierHash(dossier),
  sourceCount:dossier.sources.length,requiredPairs:30,inferenceCalls:0,automaticPublication:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2);
 if(args.length!==3)throw Error('Usage: node scripts/prepare-own-editorial-pilot.mjs complete-capture.json reviewed-facts.json private-dossier.json');
 process.stdout.write(JSON.stringify(await prepareOwnEditorialPilotFile(...args))+'\n');
}
