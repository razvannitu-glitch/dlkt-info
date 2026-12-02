import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

test('every shipped relative JavaScript import and re-export resolves inside the public package',()=>{
 const directory=new URL('../public/',import.meta.url),missing=[];
 const files=readdirSync(directory).filter(name=>name.endsWith('.js'));
 assert.ok(files.length>0,'the shipped module graph is present');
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
