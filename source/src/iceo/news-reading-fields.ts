import type {PublisherReading} from './news-page-contracts.js';
import type {Locale} from '../i18n/locale.js';
import {t} from '../i18n/locale.js';
import {editorialTranslationMessages} from '../i18n/editorial-translation-messages.js';

/** A publisher's language is metadata. Preserve its original under explicit disclosure
 * until both reading fields carry a receipt for the selected language. */
export type OriginalReadingFields='title'|'summary'|'both'|null;
export function presentOriginalReading(card:HTMLElement,locale:Locale,native:OriginalReadingFields=null):void {
 const doc=card.ownerDocument,content=card.querySelector<HTMLElement>('.card-content'),original=card.querySelector<HTMLElement>('h3');
 if(!content||!original||card.dataset.readingFields)return;
 card.dataset.readingTitle=native==='title'||native==='both'?'original':'unavailable';
 card.dataset.readingSummary=native==='summary'||native==='both'?'original':'unavailable';
 let evidence=card.querySelector<HTMLDetailsElement>(':scope > .evidence');
 if(!evidence){
  evidence=doc.createElement('details');evidence.className='evidence';
  const label=doc.createElement('summary');label.textContent=t(locale,'sourceDetails');evidence.append(label);card.append(evidence);
 }
 const heading=doc.createElement('h3'),summary=doc.createElement('p');
 const originalAnchor=original.querySelector<HTMLAnchorElement>('a[href]');
 const leaf=originalAnchor?originalAnchor.cloneNode(false) as HTMLAnchorElement:heading;
 if(leaf!==heading)heading.append(leaf);
 const missing=editorialTranslationMessages(locale).unavailable;
 const originalSummary=content.querySelector<HTMLElement>('[data-editorial-original-field="summary"]');
 leaf.textContent=native==='title'||native==='both'?original.textContent:missing;
 summary.className='card-context';summary.textContent=native==='summary'||native==='both'?originalSummary?.textContent??'':native==='title'?missing:'';
 if(native!=='both')card.dataset.readingGuard='true';
 for(const [element,field] of [[leaf,'title'],[summary,'summary']] as const){
  element.dataset.editorialOriginalField=field;element.dataset.readingField=field;element.lang=locale;element.dir='auto';element.setAttribute('translate','no');
 }
 original.replaceWith(heading);
 const wording=Array.from(content.querySelectorAll<HTMLElement>(':scope > .card-context'));
 if(heading.parentElement===content)heading.after(summary);else content.prepend(summary);
 evidence.append(original,...wording);
 card.dataset.readingFields=native==='both'?'original':'unavailable';
}


/** The publisher's own localized edition remains attributed to its publisher and links to that exact edition. */
export function presentPublisherReading(card:HTMLElement,reading:PublisherReading):void {
 presentOriginalReading(card,reading.locale);
 const content=card.querySelector<HTMLElement>('.card-content');
 const title=card.querySelector<HTMLElement>('[data-reading-field="title"]'),summary=card.querySelector<HTMLElement>('[data-reading-field="summary"]');
 if(!title||!summary||!content)return;
 for(const [element,field] of [[title,'title'],[summary,'summary']] as const){
  element.textContent=reading[field];element.dataset.publisherReadingField=field;
  delete element.dataset.editorialOriginalField;delete element.dataset.readingField;
 }
 if(title.tagName==='A')title.setAttribute('href',reading.url);
 const doc=card.ownerDocument,credit=doc.createElement('p'),source=doc.createElement('a'),license=doc.createElement('a');
 credit.className='card-boundary';source.className='source-link';source.textContent=reading.credit;source.href=reading.url;source.dataset.publisherReadingSource='true';
 license.href=reading.licenseUrl;license.textContent='CC BY 4.0';license.dataset.publisherReadingLicense='true';
 for(const link of [source,license]){link.target='_blank';link.rel='noopener noreferrer';}
 credit.append(source,doc.createTextNode(' · '),license);summary.after(credit);
 card.dataset.readingTitle='publisher';card.dataset.readingSummary='publisher';card.dataset.readingFields='publisher';
 delete card.dataset.readingGuard;
}
