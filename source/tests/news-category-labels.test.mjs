import test from 'node:test';
import assert from 'node:assert/strict';
import {LOCALES} from '../.build/src/i18n/catalog.js';
import {NEWS_CATEGORIES,newsCategoryLabel} from '../.build/src/iceo/news-taxonomy.js';

test('reader card badges and filter labels cover the entire taxonomy in all reading languages',()=>{
  for(const {code} of LOCALES){
    const labels=NEWS_CATEGORIES.map(({id})=>newsCategoryLabel(id,code));
    assert.equal(labels.length,17);
    assert.equal(new Set(labels).size,17,code);
    assert.ok(labels.every(label=>label.trim().length>0),code);
    if(code!=='en')assert.notDeepEqual(labels,NEWS_CATEGORIES.map(category=>category.label),code);
  }
  assert.equal(newsCategoryLabel('05000000','it-IT'),'Istruzione');
  assert.equal(newsCategoryLabel('17000000','zh_TW'),'天氣');
  assert.equal(newsCategoryLabel('17000000','zh-Hans'),'天气');
  assert.equal(newsCategoryLabel('13000000','ar'),'العلوم والتكنولوجيا');
  assert.equal(newsCategoryLabel('17000000','en'),'Weather');
  assert.equal(newsCategoryLabel('17000000','ro'),'Vreme');
});
