import type {IncomingMessage, ServerResponse} from 'node:http';
import {bodyJson, noQuery, respond, sameOrigin, type Environment} from '../src/account/http.js';
import {accountReadiness} from '../src/account/readiness.js';
import {isRecord, isUuid} from '../src/data/guards.js';
import {resolveIdentitySession} from '../src/identity/session.js';
import type {ProvisioningProjection} from '../src/provisioning/index.js';
import {WALLET_PROFILE_MAX_BYTES, isWalletRevision, walletSnapshot} from '../src/wallet/contracts.js';
import {REMINDER_WALLET_MAX_BYTES, REMINDER_WALLET_VERSION, WalletReminderStore, reminderSnapshot} from '../src/wallet/reminder-store.js';
import {type WalletPreferenceStore, WalletProfileStore} from '../src/wallet/store.js';

import {availableDevicePush,devicePush} from '../src/push/device.js';
import {createPushCall,PUSH_VERSION,readPushConfig} from '../src/push/store.js';
import {dispatchRequest} from '../src/push/dispatch.js';

function reminderPreviewEligible(environment: Environment, ownerId: string): boolean {
  if (environment.DLKT_INFO_REMINDERS_PREVIEW === 'all') return true;
  const list = environment.DLKT_INFO_REMINDERS_PREVIEW_OWNER_IDS;
  if (!list || list.length > 4096) return false;
  const owners = list.split(',');
  return owners.length <= 50 && owners.every(isUuid) && owners.some(id => id.toLowerCase() === ownerId.toLowerCase());
}

async function respondWithPreference<Value, State extends {readonly revision: string}>(
  req: IncomingMessage, res: ServerResponse, store: WalletPreferenceStore<Value, State>,
  maxBodyBytes: number, snapshot: (state: State | null) => unknown, advertiseReminderPreview = false,
): Promise<void> {
  function success(state: State | null): void {
    const payload = snapshot(state);
    if (advertiseReminderPreview) res.setHeader('X-DLKT-Reminder-Preview', '1');
    respond(res, 200, payload);
  }
  if (req.method === 'GET') {
    success(await store.read());
    return;
  }
  const body = await bodyJson(req, maxBodyBytes);
  if (!isRecord(body)) throw new Error('WALLET_INPUT_INVALID');
  if (req.method === 'DELETE') {
    if (Object.keys(body).join(',') !== 'expectedRevision' || !isWalletRevision(body.expectedRevision)) {
      throw new Error('WALLET_INPUT_INVALID');
    }
    await store.remove(body.expectedRevision);
    success(null);
    return;
  }
  if (Object.keys(body).sort().join(',') !== 'expectedRevision,value'
    || (body.expectedRevision !== null && !isWalletRevision(body.expectedRevision))) {
    throw new Error('WALLET_INPUT_INVALID');
  }
  success(await store.save(body.value, body.expectedRevision));
}

export async function handleWallet(
  req: IncomingMessage,
  res: ServerResponse,
  deps: {environment?: Environment; fetch?: typeof fetch; provisioning?: ProvisioningProjection} = {},
): Promise<void> {
  const environment = deps.environment ?? process.env;
  if (!['GET', 'PUT', 'DELETE'].includes(req.method ?? '')) {
    respond(res, 405, {error: 'METHOD_NOT_ALLOWED'});
    return;
  }
  if (!noQuery(req)) {
    respond(res, 400, {error: 'QUERY_NOT_ALLOWED'});
    return;
  }
  const marker=req.headers['x-dlkt-info-request'];
  // The minute scheduler uses the existing endpoint, a bearer secret and no browser marker.
  if (marker===undefined && req.headers.authorization!==undefined) {
    await dispatchRequest(req,res,environment,deps.fetch??fetch,deps.provisioning);
    return;
  }
  const push=marker===PUSH_VERSION;
  const reminders=marker===REMINDER_WALLET_VERSION;
  if (!sameOrigin(req, push ? PUSH_VERSION : reminders ? REMINDER_WALLET_VERSION : 'wallet-v1', environment)) {
    respond(res, 403, {error: 'ORIGIN_REJECTED'});
    return;
  }
  try {
    const expectedOwner = req.headers['x-dlkt-info-owner'];
    if ((push || reminders || expectedOwner !== undefined) && !isUuid(expectedOwner)) throw new Error('WALLET_OWNER_INVALID');
    const request = deps.fetch ?? fetch;
    const readiness = await accountReadiness(environment, request, deps.provisioning);
    if (!readiness.enabled || readiness.configuration.state !== 'ready') {
      if (req.method === 'GET' && !reminders && !push) respond(res, 200, walletSnapshot('unavailable'));
      else respond(res, 503, {error: 'WALLET_UNAVAILABLE'});
      return;
    }
    const session = await resolveIdentitySession(req, res, readiness.configuration, request);
    if (!session) {
      if (req.method === 'GET' && !reminders && !push) respond(res, 200, walletSnapshot('signed-out'));
      else respond(res, 401, {error: 'AUTHENTICATION_REQUIRED'});
      return;
    }
    // Bind a new client's operation to the account it verified; a silent cookie change must not retarget it.
    if (expectedOwner !== undefined && expectedOwner.toLowerCase() !== session.user.id.toLowerCase()) {
      throw new Error('WALLET_OWNER_CHANGED');
    }
    const eligible = reminderPreviewEligible(environment, session.user.id);
    const config=eligible && (environment.DLKT_INFO_PUSH_ENABLED==='1'||environment.DLKT_INFO_PUSH_PILOT_KEY!==undefined) ? readPushConfig(environment) : null;
    const pushConfig=config?.owner===session.user.id.toLowerCase()?config:null;
    const pushCall=pushConfig?createPushCall(readiness.configuration,pushConfig,request,session.accessToken):null;
    if (push) {
      if (!eligible) {respond(res,403,{error:'WALLET_FORBIDDEN'});return;}
      await devicePush(req,res,pushConfig,pushCall);
    } else if (reminders) {
      if (!eligible) {
        respond(res, 403, {error: 'WALLET_FORBIDDEN'});
        return;
      }
      const store = new WalletReminderStore(readiness.configuration, session.user.id, session.accessToken, request);
      await respondWithPreference(req, res, store, REMINDER_WALLET_MAX_BYTES, reminderSnapshot);
    } else {
      if(req.method==='GET' && pushCall && await availableDevicePush(pushCall))res.setHeader('X-DLKT-Device-Push','1');
      const store = new WalletProfileStore(readiness.configuration, session.user.id, session.accessToken, request);
      await respondWithPreference(req, res, store, WALLET_PROFILE_MAX_BYTES, state => walletSnapshot('signed-in', state), eligible);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const invalidInput = ['WALLET_INPUT_INVALID', 'WALLET_PROFILE_INVALID', 'WALLET_REMINDERS_INVALID', 'WALLET_REVISION_INVALID', 'WALLET_OWNER_INVALID', 'BODY_EMPTY'].includes(message);
    const status = message === 'WALLET_CONFLICT' || message === 'WALLET_OWNER_CHANGED' ? 409
      : message === 'WALLET_SESSION_INVALID' ? 401
        : message === 'PUSH_DEVICE_LIMIT' ? 409
        : message === 'WALLET_FORBIDDEN' ? 403
          : message === 'CONTENT_TYPE_REQUIRED' ? 415
            : message === 'BODY_TOO_LARGE' || message === 'WALLET_PROFILE_TOO_LARGE' ? 413
              : invalidInput || error instanceof SyntaxError ? 400 : 502;
    respond(res, status, {error: status === 502 ? 'WALLET_UPSTREAM_UNAVAILABLE'
      : error instanceof SyntaxError ? 'WALLET_INPUT_INVALID' : message || 'WALLET_INPUT_INVALID'});
  }
}

export default handleWallet;
