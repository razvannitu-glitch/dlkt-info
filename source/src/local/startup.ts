import {object,validCity,type City} from './contracts.js';

export interface CurrentCityStartup {
  readonly readHint:()=>Promise<unknown>;
  readonly maySelect:()=>boolean;
  readonly select:(city:City)=>Promise<void>;
}

export type CurrentCityStartupResult='selected'|'unavailable'|'superseded';

/** A server-validated country hint is weaker than every chosen city.
 * It remains visit-only and cannot establish a city, coordinates or timezone.
 */
export function currentCountryHint(value:unknown,city:City|null,explicit=false):string|null {
  if(city!==null||explicit||!object(value)||Reflect.ownKeys(value).length!==2
    ||!Object.hasOwn(value,'countryCode')||!Object.hasOwn(value,'estimated')||value.estimated!==true
    ||typeof value.countryCode!=='string'||!/^[A-Z]{2}$/u.test(value.countryCode)||value.countryCode==='ZZ')return null;
  return value.countryCode;
}

/** One current connection hint. Stored preferences never establish the current location. */
export async function initializeCurrentCity(port:CurrentCityStartup):Promise<CurrentCityStartupResult>{
  if(!port.maySelect())return 'superseded';
  let hint:unknown;
  try{hint=await port.readHint();}
  catch{return port.maySelect()?'unavailable':'superseded';}
  // A choice made while the request was pending is authoritative for this visit.
  if(!port.maySelect())return 'superseded';
  if(!object(hint)||hint.estimated!==true||!validCity(hint.city))return 'unavailable';
  await port.select(hint.city);
  return 'selected';
}
