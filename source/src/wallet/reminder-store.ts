import {validTime} from '../daily/contracts.js';
import {isRecord} from '../data/guards.js';
import {EMPTY_REMINDER_BOOK, parseReminderBook, type ReminderBook} from '../personal/reminders.js';
import type {ReadyPersistenceConfiguration} from '../persistence/contracts.js';
import {isWalletRevision} from './contracts.js';
import {WalletPreferenceStore} from './store.js';

export const REMINDER_WALLET_VERSION = 'wallet-reminders-v1';
export const REMINDER_WALLET_MAX_BYTES = 32_768;

interface ReminderState {
  readonly version: typeof REMINDER_WALLET_VERSION;
  readonly revision: string;
  readonly updatedAt: string;
  readonly value: ReminderBook;
}

function parseBook(input: unknown): ReminderBook {
  try {
    return parseReminderBook(input);
  } catch {
    throw new Error('WALLET_REMINDERS_INVALID');
  }
}

function parseState(input: unknown): ReminderState {
  if (!isRecord(input) || Object.keys(input).sort().join(',') !== 'revision,updatedAt,value,version'
    || input.version !== REMINDER_WALLET_VERSION || !isWalletRevision(input.revision) || !validTime(input.updatedAt)) {
    throw new Error('WALLET_REMINDERS_INVALID');
  }
  return {version: REMINDER_WALLET_VERSION, revision: input.revision, updatedAt: input.updatedAt, value: parseBook(input.value)};
}

export function reminderSnapshot(state: ReminderState | null) {
  return {version: REMINDER_WALLET_VERSION, revision: state?.revision ?? null, value: state?.value ?? EMPTY_REMINDER_BOOK};
}

export class WalletReminderStore extends WalletPreferenceStore<ReminderBook, ReminderState> {
  constructor(config: ReadyPersistenceConfiguration, userId: string, token: string, request = fetch) {
    super({key: REMINDER_WALLET_VERSION, version: REMINDER_WALLET_VERSION, maxBytes: REMINDER_WALLET_MAX_BYTES,
      parseValue: parseBook, parseState}, config, userId, token, request);
  }
}
