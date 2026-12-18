import test from 'node:test';
import assert from 'node:assert/strict';
import {findCity} from '../.build/src/local/cities.js';
import {cardContent} from '../.build/src/iceo/card-validation.js';
import {NewsPageService} from '../.build/src/iceo/news-page.js';
import {validNewsPage} from '../.build/src/iceo/news-page-contracts.js';
import {pageItemEventTier} from '../public/news-event-geography.js';
import {validNewsPage as publicValidate} from '../public/news-page-contracts.js';
import {article,hash,epoch,CorpusMemoryStore,NOW} from './fixtures/news-corpus.mjs';

// Replay the wording of original 0f3835218b9cd96f3afe4112 with a different
// publisher and URL. Only the original assertion can locate a robbery.
const observed='Un nepalez și un indian, jefuiți prin „metoda Maradona”, în București. Cum au fost lăsați fără bani';
const cases=[
 ['Robbery in March',null,'GB','international'],
 ['Robbery in March, United Kingdom',null,'GB','national'],
 ['Robbery in downtown',null,'PL','international'],
 ['Robbery in bank',null,'IN','international'],
 ['Robbery in metro',null,'ID','international'],
 ['Jaf în casa',null,'IN','international'],
 ['Jaf în piața',null,'BR','international'],
 ['Robbery in Tokyo','1850147','JP','local'],
 ['Robbery in 東京','1850147','JP','local'],
 [observed,'683506','RO','local'],
 [observed,'680332','RO','national'],
 [observed,null,'RO','national'],
 [observed,'2996944','FR','international'],
 ['O turistă a fost jefuită în Cluj-Napoca','681290','RO','local'],
 ['Doi bărbați, jefuiți în Craiova','680332','RO','local'],
 ['Jaf în București','683506','RO','local'],
 ['Two tourists were robbed in Edinburgh','2650225','GB','local'],
 ['Robbery in London, United Kingdom','2643743','GB','local'],
 ['Raubüberfall in Hamburg','2911298','DE','local'],
 ['Vol à main armée à Lyon','2996944','FR','local'],
 ['Robo en Madrid, España','3117735','ES','local'],
 ['Rapina a Napoli','3172394','IT','local'],
 ['Assalto em Lisboa','2267057','PT','local'],
 ['Robbery in United Kingdom',null,'GB','national'],
 ['Jaf în Georgia',null,'GE','international'],
 ['Robbery in London','2643743','GB','international'],
 ['Robbery in London, Canada','2643743','GB','international'],
 ['Robbery in Edinburgh, France','2650225','GB','international'],
 ['Two tourists from Edinburgh were robbed abroad','2650225','GB','international'],
 ['Doi turiști din București, jefuiți în străinătate','683506','RO','international'],
 ['Doi turiști, jefuiți lângă București','683506','RO','international'],
 ['Two tourists robbed near Edinburgh','2650225','GB','international'],
 ['Two tourists may have been robbed in Edinburgh','2650225','GB','international'],
 ['Un turist ar fi fost jefuit în București','683506','RO','international'],
 ['Doi turiști nu au fost jefuiți în București','683506','RO','international'],
 ['Robbery in Edinburgh?','2650225','GB','international'],
 ['Possible robbery in Edinburgh','2650225','GB','international'],
 ['Simulare de jaf în București','683506','RO','international'],
 ['Jaf în București. Poliția neagă incidentul','683506','RO','international'],
 ['Jaf în București, spre deosebire de Lyon','683506','RO','international'],
 ['Jaf în București și Lyon','683506','RO','international'],
 ['Doi turiști, jefuiți în București. Incidentul a fost în Lyon','683506','RO','international'],
];
for(const [i,[title,cityId,countryCode,expected]] of cases.entries())test('robbery location '+countryCode+' '+(cityId??'country')+' '+title,async()=>{
 const city=cityId===null?null:findCity(cityId);
 if(cityId!==null)assert.equal(city?.countryCode,countryCode);
 const card={...article(95300+i),title};card.contentHash=hash(cardContent(card));
 const service=new NewsPageService(new CorpusMemoryStore([epoch([card])]),'fixture-only-robbery-site-key-012345678901234567890123456789012345',()=>NOW+1000);
 const page=await service.read({language:'en',sourceScope:'all',geographicHome:true,filter:'all',cityId,cityConfirmed:cityId!==null,countryCode,cursor:null,period:'recent'});
 assert.ok(validNewsPage(page,NOW+1000,city??undefined));
 assert.ok(publicValidate(page,NOW+1000,city??undefined));
 assert.equal(page.total,1);
 assert.equal(page.coverage[expected],1);
 assert.equal(pageItemEventTier(page.items[0],city,countryCode),expected);
 assert.equal(page.items[0].card.sourceUrl,card.sourceUrl);
 assert.equal(page.items[0].card.contentHash,card.contentHash);
});
