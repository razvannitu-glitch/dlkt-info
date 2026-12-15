import {DATABASE_READINESS_MIGRATION,EXPECTED_SCHEMA_COUNTS,EXPECTED_SCHEMA_FINGERPRINT} from './readiness-manifest.js';

/** One explicit release transition. The previous schema has no durable reading plans.
 * No general backwards compatibility or unchecked fingerprint fallback. */
export const PREVIOUS_SCHEMA_FINGERPRINT='af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223' as const;
export const PREVIOUS_SCHEMA_MIGRATION='20261207203000_dlkt_info_reminder_push' as const;
export const PREVIOUS_SCHEMA_COUNTS=Object.freeze({relations:40,functions:86,rls:28,policies:29,triggers:35} as const);
export type SupportedSchemaFingerprint=typeof EXPECTED_SCHEMA_FINGERPRINT|typeof PREVIOUS_SCHEMA_FINGERPRINT;
export type SupportedSchemaRevision=typeof DATABASE_READINESS_MIGRATION|typeof PREVIOUS_SCHEMA_MIGRATION;
export const schemaTransitionEnabled=(env:Readonly<Record<string,string|undefined>>):boolean=>
 env.DLKT_INFO_SCHEMA_TRANSITION_V12==='1';
export function supportedSchema(revision:unknown,fingerprint:unknown,allowPrevious=false){
 if(revision===DATABASE_READINESS_MIGRATION&&fingerprint===EXPECTED_SCHEMA_FINGERPRINT)
  return {revision:DATABASE_READINESS_MIGRATION,fingerprint:EXPECTED_SCHEMA_FINGERPRINT,counts:EXPECTED_SCHEMA_COUNTS} as const;
 if(allowPrevious&&revision===PREVIOUS_SCHEMA_MIGRATION&&fingerprint===PREVIOUS_SCHEMA_FINGERPRINT)
  return {revision:PREVIOUS_SCHEMA_MIGRATION,fingerprint:PREVIOUS_SCHEMA_FINGERPRINT,counts:PREVIOUS_SCHEMA_COUNTS} as const;
 return null;
}
