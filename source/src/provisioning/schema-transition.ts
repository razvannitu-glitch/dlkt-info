import {DATABASE_READINESS_MIGRATION,EXPECTED_SCHEMA_COUNTS,EXPECTED_SCHEMA_FINGERPRINT} from './readiness-manifest.js';

/** One explicit release transition. The previous schema has no private phone pilot.
 * No general backwards compatibility or unchecked fingerprint fallback. */
export const PREVIOUS_SCHEMA_FINGERPRINT='602faa7fff15ce376eeab49f9fdaf5df23f3c909dd23bd238bf5bbf957fd9c58' as const;
export const PREVIOUS_SCHEMA_MIGRATION='20261129214232_dlkt_info_news_history_storage' as const;
export const PREVIOUS_SCHEMA_COUNTS=Object.freeze({relations:37,functions:84,rls:25,policies:29,triggers:34} as const);
export type SupportedSchemaFingerprint=typeof EXPECTED_SCHEMA_FINGERPRINT|typeof PREVIOUS_SCHEMA_FINGERPRINT;
export type SupportedSchemaRevision=typeof DATABASE_READINESS_MIGRATION|typeof PREVIOUS_SCHEMA_MIGRATION;
export const schemaTransitionEnabled=(env:Readonly<Record<string,string|undefined>>):boolean=>
 env.DLKT_INFO_SCHEMA_TRANSITION_V10==='1'&&env.DLKT_INFO_PUSH_ENABLED!=='1'&&!env.DLKT_INFO_PUSH_WORKER_KEY&&env.DLKT_INFO_PUSH_PILOT_KEY===undefined;
export function supportedSchema(revision:unknown,fingerprint:unknown,allowPrevious=false){
 if(revision===DATABASE_READINESS_MIGRATION&&fingerprint===EXPECTED_SCHEMA_FINGERPRINT)
  return {revision:DATABASE_READINESS_MIGRATION,fingerprint:EXPECTED_SCHEMA_FINGERPRINT,counts:EXPECTED_SCHEMA_COUNTS} as const;
 if(allowPrevious&&revision===PREVIOUS_SCHEMA_MIGRATION&&fingerprint===PREVIOUS_SCHEMA_FINGERPRINT)
  return {revision:PREVIOUS_SCHEMA_MIGRATION,fingerprint:PREVIOUS_SCHEMA_FINGERPRINT,counts:PREVIOUS_SCHEMA_COUNTS} as const;
 return null;
}
