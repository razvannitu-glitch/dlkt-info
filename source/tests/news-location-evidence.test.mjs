import test from 'node:test';
import assert from 'node:assert/strict';
import {hasVerifiedNeighborhoodLead} from '../.build/src/iceo/news-location-evidence.js';

const title='După 16 ani de speranțe, locuitorii din Sectorul 6 mai au de așteptat pentru Centrul Cultural Favorit.';
const summary='Lucrările la clădirea futuristă de la Centrul Cultural Favorit din Drumul Taberei, sunt în impas. Contractul de execuție expiră luna aceasta.';
test('lead attaches the physical site to the exact named headline subject and verified area',()=>{
 assert.equal(hasVerifiedNeighborhoodLead(title,summary,'Drumul Taberei'),true);
 assert.equal(hasVerifiedNeighborhoodLead('Spitalul Municipal Nord se redeschide în oraș','Spitalul Municipal Nord din Cartierul Nou se redeschide.','Cartierul Nou'),true);
 assert.equal(hasVerifiedNeighborhoodLead('Renovarea Centrul Cultural Nord continuă','Lucrările la Centrul Cultural Nord din Vatra Nouă au fost reluate.','Vatra Nouă'),true);
});
test('district mentions, competing places, future/background and unrelated subjects do not refine scope',()=>{
 for(const [headline,excerpt,anchor] of [
  [title,summary,'Pajura'],
  [title,undefined,'Drumul Taberei'],
  [title,'Centrul Cultural Favorit din PMB este închis.','PMB'],
  [title,'În trecut, lucrările la Centrul Cultural Favorit din Drumul Taberei au fost oprite.','Drumul Taberei'],
  [title,'Un vizitator al Centrul Cultural Favorit din Drumul Taberei spune că lucrările sunt în impas.','Drumul Taberei'],
  [title,'Centrul Cultural Favorit este închis. Locuitorii din Drumul Taberei vorbesc despre lucrări.','Drumul Taberei'],
  [title,'Centrul Cultural Favorit din Drumul Taberei, Londra, este închis.','Drumul Taberei'],
  [title,'Lucrările la Centrul Cultural Favorit din Drumul Taberei Nou sunt în impas.','Drumul Taberei'],
  [title,'Lucrările la Centrul Cultural Favorit din Drumul Taberei sunt în impas pentru un proiect din Londra.','Drumul Taberei'],
  [title,'Centrul Cultural Favorit din Drumul Taberei nu este închis.','Drumul Taberei'],
  [title,'Centrul Cultural Favorit din Drumul Taberei ar putea fi închis.','Drumul Taberei'],
  [title,'Lucrările la Centrul Cultural Diferit din Drumul Taberei sunt în impas.','Drumul Taberei'],
  ['București: Centrul Cultural Favorit din Londra își schimbă directorul.',summary,'Drumul Taberei'],
  ['București: Expoziție la Centrul Cultural Favorit din Pajura.',summary,'Drumul Taberei'],
  ['București: „Centrul Cultural Favorit” este subiectul unei comparații.',summary,'Drumul Taberei'],
  ['Incendiu la Centrul Cultural Favoritule','Lucrările la Centrul Cultural Favorit din Drumul Taberei sunt în impas.','Drumul Taberei'],
 ])assert.equal(hasVerifiedNeighborhoodLead(headline,excerpt,anchor),false,excerpt);
});
