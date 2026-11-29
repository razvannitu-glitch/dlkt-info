import {DATABASE_READINESS_MIGRATION,EXPECTED_SCHEMA_COUNTS,EXPECTED_SCHEMA_FINGERPRINT} from './readiness-manifest.js';

/** One explicit release transition. The prior schema is not a history schema.
 * No general backwards compatibility or unchecked fingerprint fallback. */
export const PREVIOUS_SCHEMA_FINGERPRINT='fc6df8a25190ef8c4b4f906873a3015b7aa805e21ce1a44f9117b8eefeed3b91' as const;
export const PREVIOUS_SCHEMA_MIGRATION='20261122211000_dlkt_info_country_editions' as const;
export const PREVIOUS_SCHEMA_COUNTS=Object.freeze({relations:33,functions:67,rls:21,policies:29,triggers:34} as const);
export type SupportedSchemaFingerprint=typeof EXPECTED_SCHEMA_FINGERPRINT|typeof PREVIOUS_SCHEMA_FINGERPRINT;
export type SupportedSchemaRevision=typeof DATABASE_READINESS_MIGRATION|typeof PREVIOUS_SCHEMA_MIGRATION;
export const schemaTransitionEnabled=(env:Readonly<Record<string,string|undefined>>):boolean=>
 env.DLKT_INFO_SCHEMA_TRANSITION_V9==='1'&&env.DLKT_INFO_NEWS_HISTORY_ENABLED!=='1'&&!env.DLKT_INFO_NEWS_HISTORY_WRITE_KEY;
export function supportedSchema(revision:unknown,fingerprint:unknown,allowPrevious=false){
 if(revision===DATABASE_READINESS_MIGRATION&&fingerprint===EXPECTED_SCHEMA_FINGERPRINT)
  return {revision:DATABASE_READINESS_MIGRATION,fingerprint:EXPECTED_SCHEMA_FINGERPRINT,counts:EXPECTED_SCHEMA_COUNTS} as const;
 if(allowPrevious&&revision===PREVIOUS_SCHEMA_MIGRATION&&fingerprint===PREVIOUS_SCHEMA_FINGERPRINT)
  return {revision:PREVIOUS_SCHEMA_MIGRATION,fingerprint:PREVIOUS_SCHEMA_FINGERPRINT,counts:PREVIOUS_SCHEMA_COUNTS} as const;
 return null;
}
