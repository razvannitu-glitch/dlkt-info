import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {bindLiveReaderRelease} from '../scripts/qa-live-reader-release.mjs';

const receipt = sha => ({format:'dlkt-info-public-build-1', product:'dlkt-info', version:'0.9.46',
  gitCommitSha:sha, manifestSha256:'a'.repeat(64)});
function history(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'dlkt-live-release-'));
  t.after(() => rmSync(cwd, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8', stdio:['ignore', 'pipe', 'pipe']}).trim();
  git('init', '--quiet');
  const commit = name => {
    git('-c', 'user.name=DLKT QA', '-c', 'user.email=qa@dlkt.invalid', 'commit', '--quiet', '--allow-empty', '-m', name);
    return git('rev-parse', 'HEAD');
  };
  const main = commit('main');
  git('update-ref', 'refs/remotes/origin/main', main);
  const deployed = commit('published candidate');
  const observer = commit('observer correction');
  git('checkout', '--quiet', '--detach', main);
  const divergent = commit('untrusted release');
  git('checkout', '--quiet', '--detach', observer);
  return {cwd, main, deployed, divergent};
}

test('an explicit manual published release is accepted from the observer ancestry before main merge', async t => {
  const {cwd, deployed} = history(t);
  const reads = [];
  const readRelease = async expected => {reads.push(expected);return receipt(deployed);};
  assert.equal(await bindLiveReaderRelease({eventName:'workflow_dispatch', expectedSha:deployed, readRelease, cwd}), deployed);
  assert.deepEqual(reads, [deployed]);
  await assert.rejects(bindLiveReaderRelease({eventName:'workflow_dispatch', readRelease, cwd}), /LIVE_RELEASE_UNTRUSTED/u);
});

test('scheduled, pull-request and default manual checks retain the origin/main ancestry gate', async t => {
  const {cwd, main, deployed} = history(t);
  for (const eventName of ['schedule', 'pull_request', 'workflow_dispatch']) {
    assert.equal(await bindLiveReaderRelease({eventName, readRelease:async expected => {
      assert.equal(expected, undefined);return receipt(main);
    }, cwd}), main);
    await assert.rejects(bindLiveReaderRelease({eventName, readRelease:async () => receipt(deployed), cwd}), /LIVE_RELEASE_UNTRUSTED/u);
  }
});

test('manual input must be exactly forty lowercase hexadecimal characters before any network read', async () => {
  let reads = 0;
  const readRelease = async () => {reads++;return receipt('a'.repeat(40));};
  for (const expectedSha of [null, 1, [], ' ', 'a'.repeat(39), 'a'.repeat(41), 'A'.repeat(40),
    'g'.repeat(40), 'a'.repeat(40)+'\n', 'main', '--all', '$(exit 1)', '`exit 1`']) {
    await assert.rejects(bindLiveReaderRelease({eventName:'workflow_dispatch', expectedSha, readRelease}), /LIVE_RELEASE_EXPECTED_SHA_INVALID/u);
  }
  assert.equal(reads, 0);
});

test('only workflow_dispatch may supply a release exception and unsupported events are rejected before reads', async () => {
  let reads = 0;
  const readRelease = async () => {reads++;return receipt('a'.repeat(40));};
  for (const eventName of ['schedule', 'pull_request']) {
    await assert.rejects(bindLiveReaderRelease({eventName, expectedSha:'a'.repeat(40), readRelease}), /LIVE_RELEASE_MANUAL_INPUT_REQUIRED/u);
  }
  for (const eventName of [undefined, '', 'push', 'pull_request_target', 'repository_dispatch', 'workflow_dispatch\n']) {
    await assert.rejects(bindLiveReaderRelease({eventName, expectedSha:'a'.repeat(40), readRelease}), /LIVE_RELEASE_EVENT_INVALID/u);
  }
  assert.equal(reads, 0);
});

test('a valid expected SHA must still match the exact official release receipt', async t => {
  const {cwd, main, deployed} = history(t);
  await assert.rejects(bindLiveReaderRelease({eventName:'workflow_dispatch', expectedSha:deployed,
    readRelease:async () => receipt(main), cwd}), /LIVE_RELEASE_CHANGED/u);
});

test('matching official and expected SHAs cannot authorize a divergent or unavailable commit', async t => {
  const {cwd, divergent} = history(t);
  for (const expectedSha of [divergent, '0'.repeat(40)]) {
    await assert.rejects(bindLiveReaderRelease({eventName:'workflow_dispatch', expectedSha,
      readRelease:async () => receipt(expectedSha), cwd}), /LIVE_RELEASE_UNTRUSTED/u);
  }
});

test('language work cannot continue without successful release binding, while other QA failures remain measurable', () => {
  const workflow = readFileSync(new URL('../.github/workflows/dlkt-live-reader-qa.yml', import.meta.url), 'utf8');
  const steps = workflow.split(/(?=^ {6}- name:)/mu);
  for (const name of ['Install locked offline language detector and test dependencies', 'Verify all 30 reading languages on the sampled public edition']) {
    const step = steps.find(value => value.startsWith('      - name: '+name+'\n'));
    const expression = step?.match(/^ {8}if: \$\{\{ (.+) \}\}$/mu)?.[1];
    assert.ok(expression, 'the real language step has an explicit gate');
    const permitted = (eventName, outcome, canceled = false) => runInNewContext(expression, {
      cancelled:() => canceled, steps:{bind_public_release:{outcome}}, github:{event_name:eventName},
    });
    for (const eventName of ['schedule', 'workflow_dispatch']) {
      for (const outcome of ['failure', 'skipped', 'cancelled']) assert.equal(permitted(eventName, outcome), false);
      assert.equal(permitted(eventName, 'success'), true);
      assert.equal(permitted(eventName, 'success', true), false);
    }
    assert.equal(permitted('pull_request', 'success'), false);
  }
  const binding = steps.find(value => value.startsWith('      - name: Bind the public contracts to the release on the official site\n'));
  assert.match(binding ?? '', /^ {8}id: bind_public_release$/mu);
});

test('only an explicit manual reading-only scope omits the full reader and account checks', () => {
  const workflow = readFileSync(new URL('../.github/workflows/dlkt-live-reader-qa.yml', import.meta.url), 'utf8');
  const scope = workflow.match(/^ {6}scope:\n((?: {8,}.+\n)+)/mu)?.[1];
  assert.ok(scope, 'manual runs expose a scope choice');
  assert.match(scope, /^ {8}type: choice$/mu);
  assert.match(scope, /^ {8}default: full$/mu);
  assert.deepEqual([...scope.matchAll(/^ {10}- (.+)$/gmu)].map(match => match[1]), ['full', 'reading-only']);
  const steps = workflow.split(/(?=^ {6}- name:)/mu);
  for (const name of ['Inspect public homepage on four viewports',
    'Verify credential-free account probe against offline fixtures',
    'Verify production anonymous account and session HTTP boundary']) {
    const step = steps.find(value => value.startsWith('      - name: '+name+'\n'));
    const expression = step?.match(/^ {8}if: \$\{\{ (.+) \}\}$/mu)?.[1];
    assert.ok(expression, name+' has a scope gate');
    const permitted = (eventName, scope) => runInNewContext(expression, {
      github:{event_name:eventName}, inputs:scope === undefined ? {} : {scope},
    });
    for (const scope of [undefined, '', 'full', 'unknown']) {
      assert.equal(permitted('workflow_dispatch', scope), true, 'manual runs retain the full default');
    }
    assert.equal(permitted('workflow_dispatch', 'reading-only'), false);
    for (const eventName of ['schedule', 'pull_request']) {
      for (const scope of [undefined, '', 'full', 'reading-only']) {
        assert.equal(permitted(eventName, scope), true, 'automatic runs retain the full checks');
      }
    }
  }
});

test('reading-only keeps unconditional release binding and standalone language report collection', () => {
  const workflow = readFileSync(new URL('../.github/workflows/dlkt-live-reader-qa.yml', import.meta.url), 'utf8');
  const steps = workflow.split(/(?=^ {6}- name:)/mu);
  const binding = steps.find(value => value.startsWith('      - name: Bind the public contracts to the release on the official site\n'));
  assert.doesNotMatch(binding, /^ {8}if:/mu);
  assert.match(binding, /DLKT_QA_EXPECTED_DEPLOYED_SHA: \$\{\{ inputs.expected_deployed_sha \|\| '' \}\}/u);
  assert.match(binding, /node scripts\/qa-live-reader-release\.mjs/u);
  const reading = steps.find(value => value.startsWith('      - name: Verify all 30 reading languages on the sampled public edition\n'));
  assert.match(reading, /run: node scripts\/qa-live-reader\.mjs --reading-languages all --city "\$DLKT_QA_CITY"/u);
  const artifact = steps.find(value => value.startsWith('      - name: Preserve screenshots and measured browser report\n'));
  assert.match(artifact, /^ {8}if: always\(\)$/mu);
  assert.match(artifact, /^ {10}path: \$\{\{ runner.temp \}\}\/dlkt-live-reader$/mu);
});
