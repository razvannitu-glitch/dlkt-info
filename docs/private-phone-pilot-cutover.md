# Private phone pilot

The code targets the existing official Wallet and one verified owner. The pilot is idle until the operator runs the foreground checker after this device enrolls and the owner chooses a reminder. No standing job or provider subscription is created by this release. No purchase is necessary to run the existing infrastructure. Provider metering still applies to the bounded requests.

## Official cutover

1. Run the full signed-off local checks with Node 22. Run `npm run verify:release`, `npm run package:local`, `npm run qa:prelaunch`. Check that the deployment provider can read the exact committed source and the database tool can execute the migration as the approved database owner.
2. With push disabled and its worker key absent, enable only `DLKT_INFO_SCHEMA_TRANSITION_V10=1` and ship this release to the production alias. Verify the release and signed-in account against the currently live v10 receipt. The authorized v10 revision is `20261129214232_dlkt_info_news_history_storage` with fingerprint `602faa7fff15ce376eeab49f9fdaf5df23f3c909dd23bd238bf5bbf957fd9c58`. Keep `DLKT_INFO_REAL_DATA_ENABLED=0`, `DLKT_INFO_SOURCE_ACQUISITION_ENABLED=0` and `DLKT_INFO_DELIVERY_WORKERS_ENABLED=0` in every phase.
3. Apply the entire committed file `source/supabase/migrations/20261207203000_dlkt_info_reminder_push.sql` as one transaction using the authorized database change channel. It verifies v10, adds three private tables and an owner-guarded RPC, pins the admission trigger and the RPC bodies in the attestation, then verifies v11 before commit. Verify a fresh read of `select public.dlkt_info_read_database_readiness()` through the existing publishable-key endpoint. Expect ready true, revision `20261207203000_dlkt_info_reminder_push`, fingerprint `af4e9cb578e708e31a157df38f220df664396abcc1ce717456ecb253b0c9c223`, 40 relations, 86 functions, 28 RLS tables, 29 policies, 35 triggers, all 14 checks true and a valid instance-bound activation receipt. Query the private control table as its database owner and verify it has zero rows.
4. Prepare the strict v11 deployment with transition unset or zero, `DLKT_INFO_PUSH_ENABLED=1`, `DLKT_INFO_REMINDER_PUSH_CAPABILITY=phone-pilot-v1` and exactly one verified UUID in `DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS`. Keep `DLKT_INFO_REMINDERS_PREVIEW` distinct from `all`. Use four independent secrets. Generate a distinct random 32-byte base64url value for each of `DLKT_INFO_PUSH_RUN_SECRET`, `DLKT_INFO_PUSH_WORKER_KEY` and `DLKT_INFO_PUSH_STORAGE_KEY`. Generate a P-256 VAPID pair for `DLKT_INFO_PUSH_VAPID_PRIVATE_KEY` and `DLKT_INFO_PUSH_VAPID_PUBLIC_KEY` in unpadded base64url form. Set `DLKT_INFO_PUSH_VAPID_SUBJECT=https://www.dlkt.info/`. Keep values in approved secret storage. Leave other applications' `CRON_SECRET` untouched. Deploy and verify the canonical alias still serves the signed-in profile. Generate and transfer only the SHA-256 hex digest of the exact UTF-8 worker key for the SQL provisioning step.
5. Use a bound-parameter query in the authorized database channel for the confirmed UUID, expected verified email and hex digest. Require exactly one inserted row. An existing singleton is a hard stop. The insert cannot replace or silently rearm a previous pilot.

```sql
insert into dlkt_info_private.reminder_push_pilot(owner_id,key_hash,enabled)
select id,$3,true from auth.users
 where id=$1::uuid and lower(email)=lower($2) and email_confirmed_at is not null
returning owner_id,enabled,first_enrolled_at,armed_at,ends_at,tick_count,reserved_count;
```

## Device test

The home-screen app can enroll during the following seven days. It makes no scheduled requests while waiting. On iOS use the installed Home Screen app, open Wallet, choose the device notification action and approve the operating-system prompt. On Android or Windows use a supporting browser. Make a new short parking or other reminder and select the device explicitly. Verify the one subscribed device and at least one admission using only safe counts. The clock and counters must still be empty/zero. Browser permission alone does not confirm DB registration.

```sql
select p.enabled,p.first_enrolled_at,p.armed_at,p.ends_at,p.tick_count,p.reserved_count,
       (select count(*) from dlkt_info_private.reminder_push_devices d where d.owner_id=p.owner_id) as devices,
       (select count(*) from jsonb_object_keys(p.admissions)) as opted_in_cases
from dlkt_info_private.reminder_push_pilot p where owner_id=$1::uuid;
```

Once the owner is ready, inject the single-purpose run secret into the current operator process through the secret manager, set `DLKT_INFO_RUN_PRIVATE_PUSH_PILOT=1` and execute `node scripts/reminder-push-pilot.mjs --run`. No secret belongs on the command line. There is one request at each of 0, 50, 100, 150, 200 and 250 seconds. The first post-enrollment request starts the database five-minute window. Transport failures stop the runner. Every delivery claim independently consumes one of at most five attempts, including uncertain outcomes. The database checks unique device/timestamp tags, current effective per-case opt-in, quiet hours, device state, age and the single-owner boundary. One provider acceptance confirms transport handoff. The owner confirms that the lock-screen notification appeared on the physical device. On completion the operator checks the counts and statuses without selecting ciphertext, endpoint hashes, secret values or private case contents.

```sql
select p.tick_count,p.reserved_count,p.armed_at,p.ends_at,r.status,count(r.device_id)
from dlkt_info_private.reminder_push_pilot p left join dlkt_info_private.reminder_push_devices d on d.owner_id=p.owner_id
left join dlkt_info_private.reminder_push_receipts r on r.device_id=d.id
where p.owner_id=$1::uuid group by p.tick_count,p.reserved_count,p.armed_at,p.ends_at,r.status;
```

## Stop, cleanup and rollback

Stop the foreground process to cancel further scheduled requests. Disable the single pilot row immediately to block new claims. A request already handed to a device's provider can still arrive within its TTL. Capture aggregate results first, then delete only the authorized single-owner pilot row using a parameter-bound owner ID and worker-key digest. This also removes its devices, sealed endpoints, admissions and receipts through existing foreign keys. The user's reminder book remains intact. Existing device permission and prior per-case choices cannot enroll a subsequent pilot automatically. The client can also remove its local subscription. Re-run requires fresh explicit operator authorization, a new key/pilot row, new device enrollment and fresh per-case consent. Never reset counters of an existing row.

```sql
update dlkt_info_private.reminder_push_pilot set enabled=false where owner_id=$1::uuid and key_hash=$2;
delete from dlkt_info_private.reminder_push_pilot where owner_id=$1::uuid and key_hash=$2;
```

Remove the private push flags and secrets in a new strict-v11 release after cleanup. Before the migration commits, the prior v10 app remains a valid rollback. After it commits, keep the bridge-capable binary or a strict v11 successor. An older v10-only application rejects the new database even if the push feature is switched off. A failed transactional post-check rolls back the database change. Any deliberate physical schema reversal after commit is a separate reviewed operation.

## Compact production configuration

For a deployment reaching its provider environment-size limit, set only `DLKT_INFO_PUSH_PILOT_KEY` for the entire private pilot. Generate 32 fresh random bytes in a privileged secret manager, encode as unpadded base64url (43 characters) and keep it persistent across deployments and sign-ins. Remove the eight dedicated legacy entries listed in step 4, including both activation flags and all dedicated key material. The existing single-owner allowlist, strict v11 receipt, official origin, production environment and three unrelated execution flags set to zero are still required. The independent scheduler secret used by other features stays untouched.

The normalized lowercase owner UUID, canonical origin, capability version and separate HKDF purpose names bind the derived worker, storage, run and signing keys. Changing the master or owner starts a new cryptographic identity, so rotate it only after the authorized test is closed and existing enrollments have been cleaned up. There is no extra database migration. A master or a legacy key cannot authorize dispatch as the run-only bearer.

A privileged one-time preparer can import `privatePhoneOperatorCredentials(master, verifiedOwnerUuid)` from `source/src/push/compact.mjs`. Store only the returned worker digest in the singleton database row; pass only the derived `runSecret` to a dedicated operator process through the secret manager. Never output either secret to the terminal. The runner rejects a process with `DLKT_INFO_PUSH_PILOT_KEY` present. Ensure its environment is scrubbed rather than adding the derived token to a shell that already contains the master.
