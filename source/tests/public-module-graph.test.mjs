import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import ts from 'typescript';
import {preparePublicRelease} from '../scripts/prepare-public-release.mjs';

test('every shipped relative JavaScript import and re-export resolves inside the public package',t=>{
 const root=mkdtempSync(join(tmpdir(),'dlkt-module-graph-'));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'api'));
 cpSync('public',join(root,'public'),{recursive:true});
 copyFileSync('package.json',join(root,'package.json'));
 copyFileSync('vercel.public.json',join(root,'vercel.public.json'));
 writeFileSync(join(root,'RELEASE-0.9.46.json'),JSON.stringify({product:'dlkt-info',version:'0.9.46',revision:'iceo-primary-mesh-1',files:{'src/fixture.ts':'f'.repeat(64)}})+'\n');
 mkdirSync(join(root,'.build/src/audience'),{recursive:true});
 copyFileSync('.build/src/audience/browser.js',join(root,'.build/src/audience/browser.js'));
 const output=preparePublicRelease(root,{projectId:'prj_3JKAWw8EvzWKNPqFNFxk4iDL2l7P',build:true});
 const directory=pathToFileURL(join(root,'public-launch')+'/'),missing=[];
 const files=output.publicFiles.filter(name=>name.endsWith('.js'));
 assert.ok(files.length>0,'the shipped module graph is present');
 assert.ok(files.includes('audience-browser.js'),'the build-only audience module is included in the observed package');
 let checked=0;
 for(const name of files){
  const file=new URL(name,directory),source=ts.createSourceFile(name,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  function visit(node){
   const specifier=(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))?node.moduleSpecifier:
    ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword?node.arguments[0]:undefined;
   if(specifier&&ts.isStringLiteralLike(specifier)&&specifier.text.startsWith('.')){
    checked++;
    const target=new URL(specifier.text,file);
    if(!target.href.startsWith(directory.href)||target.search||target.hash||!existsSync(fileURLToPath(target)))missing.push(name+' -> '+specifier.text);
   }
   ts.forEachChild(node,visit);
  }
  visit(source);
 }
 assert.ok(checked>0,'relative module edges were inspected');
 assert.deepEqual(missing,[],'unresolved public module edges prevent reader initialization');
});
