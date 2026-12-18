import test from 'node:test';
import assert from 'node:assert/strict';
import * as compiled from '../.build/src/iceo/news-taxonomy.js';
import * as browser from '../public/news-taxonomy.js';
const observed='Mirel Rădoi își extinde imperiul. Afacerea de milioane de euro cu care dă lovitura în Iași';
const origin='https://www.prosport.ro/diverse/mirel-radoi-afaceri-judetul-iasi-milioane-euro-20590606';
test('the stated value of a business supports economy regardless of publisher, unlike a bare deal, crime or prize',()=>{
 for(const api of [compiled,browser]){
  for(const title of [observed,'O afacere de 12 milioane de lei la Cluj','Afacerea de un miliard de dolari se extinde']){
   assert.equal(api.classifyNewsSubject(title,origin)?.category,'04000000',title);
  }
  for(const title of ['Afacerea cu care dă lovitura în Iași','Premiul de milioane de euro a fost câștigat','Poliția a oprit o fraudă de milioane de lei','Afacerea secolului la teatru']){
   assert.notEqual(api.classifyNewsSubject(title,origin)?.category,'04000000',title);
  }
 }
});
