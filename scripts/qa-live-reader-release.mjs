import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {checkedOfficialRelease, readOfficialRelease} from './qa-live-reader.mjs';

/** A manual exact-release check may precede merge; automatic checks retain the main-history gate. */
export async function bindLiveReaderRelease({eventName, expectedSha = '', readRelease = readOfficialRelease, cwd = process.cwd()}) {
  assert.ok(['workflow_dispatch', 'schedule', 'pull_request'].includes(eventName), 'LIVE_RELEASE_EVENT_INVALID');
  assert.ok(typeof expectedSha === 'string' && (expectedSha === '' || /^[a-f0-9]{40}$/u.test(expectedSha)),
    'LIVE_RELEASE_EXPECTED_SHA_INVALID');
  assert.ok(expectedSha === '' || eventName === 'workflow_dispatch', 'LIVE_RELEASE_MANUAL_INPUT_REQUIRED');
  const expected = expectedSha === '' ? undefined : expectedSha;
  const receipt = checkedOfficialRelease(await readRelease(expected), expected);
  const ancestorOf = expected === undefined ? 'refs/remotes/origin/main' : 'HEAD';
  let trusted = false;
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', receipt.gitCommitSha, ancestorOf], {cwd, stdio:'ignore'});
    trusted = true;
  } catch { /* Missing commits, unavailable history and divergent releases all fail closed. */ }
  assert.ok(trusted, 'LIVE_RELEASE_UNTRUSTED');
  return receipt.gitCommitSha;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await bindLiveReaderRelease({
    eventName:process.env.GITHUB_EVENT_NAME,
    expectedSha:process.env.DLKT_QA_EXPECTED_DEPLOYED_SHA ?? '',
  }));
}
