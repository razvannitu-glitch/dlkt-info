// The QA runner applies independent language evidence to the exact rendered text.
import {confirmsFieldLanguage,confirmsPublisherFieldLanguage} from '../source/src/iceo/field-language.ts';
export {confirmsFieldLanguage,confirmsPublisherFieldLanguage};
const expandedLocales=new Set(['id','ms','sw']);
const requiresExpanded=locale=>expandedLocales.has(locale);
export function compactObservationEvidence(locale){
  return {
    field: value=>!requiresExpanded(locale)&&confirmsFieldLanguage(value,locale),
    publisher: value=>!requiresExpanded(locale)&&confirmsPublisherFieldLanguage(value,locale),
    expanded:requiresExpanded(locale)
  };
}
let expandedRuntime;
// Explicitly fail closed if an operator has not built the verified source.
// Do not silently substitute the compact detector or trust a claimed locale.
export async function observedLanguageEvidence(locale,values){
  if(!requiresExpanded(locale))return compactObservationEvidence(locale);
  const {confirmsExpandedFieldLanguage}=await (expandedRuntime??=import('../source/.build/src/iceo/field-language-expanded.js'));
  const accepted=new Set();
  for(const value of new Set(values)){
    if(typeof value==='string'&&value.trim()&&await confirmsExpandedFieldLanguage(value,locale))accepted.add(value);
  }
  const exact=value=>accepted.has(value);
  return {field:exact,publisher:exact,expanded:true};
}
