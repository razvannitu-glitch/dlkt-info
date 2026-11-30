import test from 'node:test';
import assert from 'node:assert/strict';
import {glanceCalendarDate,forecastPresentation,forecastRange} from '../.build/src/glance/presentation.js';

const forecast=(low,high)=>Object.freeze({
 kind:'forecast',
 text:`Hourly forecast temperatures ${low}–${high} °C. Total precipitation 0 mm over the six hourly periods.`,
});

test('calendar uses complete weekdays, native order and the selected city day',()=>{
 const monday=Date.parse('2026-11-30T17:00:00Z');
 assert.equal(glanceCalendarDate(monday,'Europe/Bucharest','ro'),'Luni, 30 noiembrie 2026');
 assert.equal(glanceCalendarDate(monday,'Europe/Bucharest','en'),'Monday, November 30, 2026');
 assert.equal(glanceCalendarDate(monday,'Europe/Bucharest','it'),'Lunedì 30 novembre 2026');
 const boundary=Date.parse('2026-11-29T22:30:00Z');
 assert.equal(glanceCalendarDate(boundary,'Europe/Bucharest','ro'),'Luni, 30 noiembrie 2026');
 assert.equal(glanceCalendarDate(boundary,'America/Los_Angeles','ro'),'Duminică, 29 noiembrie 2026');
});

test('temperature endpoints remain explicit across negative, mixed, positive and equal ranges',()=>{
 for(const [locale,low,high,expected] of [
  ['ro','-4.8','-3.8','−4,8\u00a0°C … −3,8\u00a0°C'],
  ['en','12','15.4','12\u00a0°C … 15.4\u00a0°C'],
  ['ro','-2','3','−2\u00a0°C … 3\u00a0°C'],
  ['it','7','7','7\u00a0°C'],
  ['ro','-0','0','0\u00a0°C'],
 ]){
  const card=forecast(low,high),display=forecastPresentation(card,locale);
  assert.ok(display);assert.equal(display.text,expected);assert.equal(forecastRange(card,locale),expected);
  assert.ok(display.minimum.endsWith('\u00a0°C'));assert.ok(display.maximum.endsWith('\u00a0°C'));
  assert.doesNotMatch(display.text,/–-|–−|−0(?:[^\d]|$)/u);
 }
});

test('unusable temperature evidence does not manufacture a range',()=>{
 assert.equal(forecastPresentation({kind:'transport',text:forecast('1','2').text},'ro'),null);
 assert.equal(forecastPresentation({kind:'forecast',text:'Unavailable'},'ro'),null);
 assert.equal(forecastPresentation(forecast('10','5'),'ro'),null);
 assert.equal(forecastPresentation(forecast('9'.repeat(400),'9'.repeat(400)),'ro'),null);
});

test('locale projection preserves the checked original and its complete numeric precision',()=>{
 const card=forecast('-4.8125','-3.8125'),before=JSON.stringify(card);
 assert.equal(forecastRange(card,'ro'),'−4,8125\u00a0°C … −3,8125\u00a0°C');
 assert.equal(forecastRange(card,'en'),'−4.8125\u00a0°C … −3.8125\u00a0°C');
 for(const locale of ['ro','en','it','tr','ar','ja','zh-Hans','he'])assert.ok(forecastPresentation(card,locale));
 assert.equal(JSON.stringify(card),before);
});
