import {isEditionTerritoryName} from '../explore/geography.js';
import type {City} from './contracts.js';

/** The area is explicitly chosen for a city. IP and GPS city hints never supply it. */
export function validNewsNeighborhood(value: unknown, city?:City): value is string {
  return typeof value === 'string' && value.length >= 2 && value.length <= 64
    && value === value.normalize('NFC') && /^[\p{L}\p{N}]+(?:[\p{M}\p{L}\p{N} ’'-]*[\p{L}\p{M}\p{N}])?$/u.test(value)
    && /\p{L}/u.test(value) && !value.includes('  ') && (!city || !isEditionTerritoryName(value,city));
}

/** Sectorul 6 and Sector 6 identify the same Romanian administrative sector.
 * Other place names retain all their words and numbers. */
export function equivalentNeighborhood(left:string,right:string):boolean {
 const key=(value:string)=>value.normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC')
  .toLowerCase().replace(/[’‘]/gu,"'").trim().replace(/^sector(?:ul|ului)? ([1-6])$/u,'sector $1');
 return key(left)===key(right);
}

export interface EditionPlaceSearch {
  readonly cityQuery: string;
  readonly neighborhood?: string;
  readonly cityId?: string;
}

export function editionPlaceSearch(input: string): EditionPlaceSearch | null {
  const query = input.trim().normalize('NFC');
  if (/^drumul\s+taberei$/iu.test(query)) {
    return {cityQuery: 'Bucuresti', neighborhood: 'Drumul Taberei', cityId: '683506'};
  }
  const pieces = query.split('/');
  if (pieces.length === 1) return {cityQuery: query};
  const cityQuery = pieces[0]?.trim(), neighborhood = pieces[1]?.trim();
  if (pieces.length !== 2 || !cityQuery || !validNewsNeighborhood(neighborhood)) return null;
  return {cityQuery, neighborhood};
}
