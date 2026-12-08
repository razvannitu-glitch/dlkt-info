import assert from 'node:assert/strict';
import {cityJson} from '../source/src/local/city-data.ts';
import {validNewsCityId} from '../source/public/news-page-contracts.js';

const dayMs = 86_400_000;
const firstDay = Date.UTC(2026, 11, 8);
let orderedIds;

function cityRotation() {
  if (orderedIds) return orderedIds;
  const data = JSON.parse(cityJson);
  assert.ok(data.version === 'dlkt-cities-1' && data.rows?.length && data.rows.length <= 100_000, 'PUBLIC_CITY_CATALOG');
  const countries = new Map(), ids = new Set();
  for (const [id, , code] of data.rows) {
    assert.ok(validNewsCityId(id) && !ids.has(id) && /^[A-Z]{2}$/u.test(code), 'PUBLIC_CITY_CATALOG_ROW');
    ids.add(id);
    if (!countries.has(code)) countries.set(code, {code, ids:[], next:0});
    countries.get(code).ids.push(id);
  }
  const groups = [...countries.values()].sort((a,b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  const sequence = [];
  let previous;
  while (sequence.length < ids.size) {
    // Serve the least-sampled fraction of any country, breaking ties by its code.
    // This reaches every country before its second city and spreads larger countries across the cycle.
    let chosen;
    for (const group of groups) {
      if (group === previous || group.next === group.ids.length) continue;
      if (!chosen || group.next * chosen.ids.length < chosen.next * group.ids.length) chosen = group;
    }
    chosen ??= previous;
    sequence.push(chosen.ids[chosen.next++]);
    previous = chosen;
  }
  orderedIds = sequence;
  return orderedIds;
}

export function rotatingCityId(time = Date.now()) {
  assert.ok(Number.isFinite(time), 'PUBLIC_CITY_DATE');
  const cities = cityRotation();
  const day = Math.floor((time - firstDay) / dayMs);
  return cities[((day % cities.length) + cities.length) % cities.length];
}
