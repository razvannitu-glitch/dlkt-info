import {cityJson} from './city-data.js';
import {object,validCity,finite,type City} from './contracts.js';
// IP hints match aliases within one country. Full-text search fills the same
// lazy indexes when it first needs the other names and regional contexts.
class IndexedCity {
 readonly originalNames:readonly string[];
 private normalizedNames:readonly string[]|undefined;
 private normalizedContext:string|undefined;

 constructor(readonly city:City,aliases:readonly string[],readonly population:number){
  this.originalNames=[city.name,...aliases];
 }
 get names():readonly string[]{
  return this.normalizedNames??=this.originalNames.map(normalizePlace);
 }
 get context():string{
  return this.normalizedContext??=normalizePlace(this.city.country+' '+this.city.countryCode+' '+this.city.region);
 }
}
export function normalizePlace(text:string):string {
 // Latin accents can vary in IP hints. Other scripts use combining marks to spell distinct names.
 return text.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1')
  .toLocaleLowerCase('en').replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
}
let index:readonly IndexedCity[]|null=null;
let byId:ReadonlyMap<string,IndexedCity>|null=null;
type CityNameIndex=Map<string,City|null>;
const namesByCountry=new Map<string,{exact:CityNameIndex;unvocalized:CityNameIndex}>();
const vowelScript=/[\p{Script=Hebrew}\p{Script=Arabic}]/u;
const optionalVowels=/[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7\u0610-\u061A\u064B-\u0652\u0670]/gu;
function indexSpelling(index:CityNameIndex,name:string,city:City):void {
 const prior=index.get(name);
 if(prior===undefined)index.set(name,city);
 else if(prior&&prior.id!==city.id)index.set(name,null);
}
function catalog():readonly IndexedCity[]{
 if(index)return index;const data:unknown=JSON.parse(cityJson);if(!object(data)||data.version!=='dlkt-cities-1'||!Array.isArray(data.rows)||data.rows.length>100000)throw Error('CITY_CATALOG_INVALID');
 const ids=new Set<string>();
 index=data.rows.map((row:unknown)=>{if(!Array.isArray(row)||row.length!==10||!Array.isArray(row[9])||row[9].some(n=>typeof n!=='string'))throw Error('CITY_CATALOG_INVALID');const c={id:row[0],name:row[1],countryCode:row[2],country:row[3],region:row[4],lat:row[5],lon:row[6],timezone:row[7]};if(!validCity(c)||!finite(row[8],0,1000000000)||ids.has(c.id))throw Error('CITY_CATALOG_INVALID');ids.add(c.id);return new IndexedCity(c,row[9] as string[],row[8]);});
 byId=new Map(index.map(x=>[x.city.id,x]));return index;
}
export function findCity(id:string):City|null{catalog();return byId?.get(id)?.city??null;}
// This index is server-only. Exact canonical names are eligible; an alternate
// spelling for a different city also makes that name ambiguous.
let eventCityNames:Map<string,City|null>|undefined;
export function unambiguousEventCity(name:string):City|null {
 if(!name||name.length>100)return null;
 if(!eventCityNames){
  const candidates=new Map<string,City|null>(),cities=catalog();
  for(const {city} of cities){
   const key=normalizePlace(city.name);
   candidates.set(key,candidates.has(key)?null:city);
  }
  for(const entry of cities)for(const alias of entry.originalNames.slice(1)){
   const key=normalizePlace(alias),existing=candidates.get(key);
   if(existing&&existing.id!==entry.city.id)candidates.set(key,null);
  }
  eventCityNames=candidates;
 }
 return eventCityNames.get(normalizePlace(name))??null;
}
/** Public reference metadata only; never a person's home or saved preferences. */
export function cityAliases(id:string):readonly string[]{
 catalog();
 const item=byId?.get(id);
 if(!item)return Object.freeze([]);
 const names=[...new Set(item.originalNames.map(name=>name.normalize('NFC').trim()))].filter(name=>name.length<=100&&(name.length>=3||name.length===2&&/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u.test(name)));
 // The cap must not discard a city's native name behind many Latin transliterations.
 const scripts=[/\p{Script=Han}/u,/\p{Script=Hiragana}/u,/\p{Script=Katakana}/u,/\p{Script=Hangul}/u,/\p{Script=Cyrillic}/u,/\p{Script=Arabic}/u,/\p{Script=Greek}/u,/\p{Script=Hebrew}/u,/\p{Script=Devanagari}/u,/\p{Script=Thai}/u];
 const priority=[names[0],...scripts.flatMap(script=>names.filter(name=>script.test(name)).slice(0,2)),...names].filter((name):name is string=>name!==undefined);
 return Object.freeze([...new Set(priority)].slice(0,32));
}
type CatalogCountry=Readonly<{code:string;name:string}>;
let countryList:readonly CatalogCountry[]|undefined;
export function listCountries():readonly CatalogCountry[]{
 if(countryList)return countryList;
 const countries=new Map<string,string>();for(const item of catalog())countries.set(item.city.countryCode,item.city.country);
 return countryList=Object.freeze([...countries].map(([code,name])=>Object.freeze({code,name})).sort((a,b)=>a.name.localeCompare(b.name,'en')));
}
export function searchCities(input:string,country:string|null=null,limit=8):readonly City[]{
 if(input.length>100||!Number.isInteger(limit)||limit<1||limit>12)throw Error('CITY_SEARCH_INVALID');const q=normalizePlace(input);if(!q)return[];const tokens=q.split(' ');
 return catalog().map(x=>{const primary=x.names[0]??'';const alias=(q.length>1||!/^[a-z0-9]$/u.test(q))&&x.names.some(n=>n.startsWith(q));const all=q.length>1&&tokens.every(t=>x.names.some(n=>n.split(' ').some(p=>p.startsWith(t)))||x.context.split(' ').some(p=>p.startsWith(t)));return{x,score:primary===q?0:q.length>1&&x.names.includes(q)?1:primary.startsWith(q)?2:alias?3:all?4:9};}).filter(v=>v.score<9).sort((a,b)=>a.score-b.score||Number(b.x.city.countryCode===country)-Number(a.x.city.countryCode===country)||b.x.population-a.x.population||a.x.city.id.localeCompare(b.x.city.id)).slice(0,limit).map(v=>v.x.city);
}
export function suggestCity(name:string,country:string):City|null {
 const q=normalizePlace(name);
 if(!q||!/^[A-Z]{2}$/u.test(country))return null;
 let names=namesByCountry.get(country);
 if(!names){
  names={exact:new Map(),unvocalized:new Map()};
  for(const entry of catalog()){
   if(entry.city.countryCode!==country)continue;
   for(const spelling of entry.names){
    indexSpelling(names.exact,spelling,entry.city);
    if(vowelScript.test(spelling))indexSpelling(names.unvocalized,spelling.replace(optionalVowels,''),entry.city);
   }
  }
  namesByCountry.set(country,names);
 }
 if(names.exact.has(q))return names.exact.get(q)??null;
 return vowelScript.test(q)?names.unvocalized.get(q.replace(optionalVowels,''))??null:null;
}
export function nearbyCities(lat:number,lon:number):readonly {city:City;distanceKm:number}[]{
 if(!finite(lat,-90,90)||!finite(lon,-180,180))throw Error('CITY_COORDINATES_INVALID');const rad=Math.PI/180;
 return catalog().map(({city})=>{const a=Math.sin((city.lat-lat)*rad/2)**2+Math.cos(lat*rad)*Math.cos(city.lat*rad)*Math.sin((city.lon-lon)*rad/2)**2;return{city,distanceKm:Math.round(6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(Math.max(0,1-a)))*10)/10};}).filter(r=>r.distanceKm<=50).sort((a,b)=>a.distanceKm-b.distanceKm).slice(0,5);
}
