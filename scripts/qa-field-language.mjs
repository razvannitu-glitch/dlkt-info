import {detectAll} from 'tinyld/heavy';

// This is independent evidence for a native field in the QA runner. Comparing
// all model languages avoids forcing unrelated copy into the requested locale.
export function confirmsFieldLanguage(value, locale) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const text = value.normalize('NFC').replace(/(?:https?:\/\/|www\.)\S+/giu, ' ');
  const segments = new Intl.Segmenter(locale, {granularity: 'word'}).segment(text);
  const words = Array.from(segments).filter(part => part.isWordLike && /\p{L}/u.test(part.segment));
  if (words.length < 3) return false;
  // Names, acronyms and numbers can look like prose to a language model.
  if (/\p{Cased_Letter}/u.test(text) && !words.some(({segment}) => /^\p{Ll}/u.test(segment))) return false;
  const candidates = detectAll(text);
  // Multiple candidates, unsupported locales and ambiguous script variants
  // remain unconfirmed. The model's ranking scores are not probabilities.
  return candidates.length === 1 && candidates[0].lang === locale;
}
