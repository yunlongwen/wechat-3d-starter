import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { bitifulCredentials } from '../tools/bitiful-config.mjs';

const pair = { BITIFUL_ACCESS_KEY_ID: 'fixture-id', BITIFUL_SECRET_ACCESS_KEY: 'fixture-secret' };
test('Bitiful uses a complete environment pair without reading a file', () => {
    assert.deepEqual(bitifulCredentials(pair, '/missing'), { accessKeyId: 'fixture-id', secretAccessKey: 'fixture-secret' });
});
test('Bitiful reads private local JSON and never mixes credential sources or prints bad JSON', t => {
    const home = mkdtempSync(path.join(tmpdir(), 'bitiful-fixture-'));
    t.after(() => rmSync(home, {recursive:true, force:true}));
    const dir = path.join(home,'.config/game-bitiful');
    mkdirSync(dir, { recursive:true, mode:0o700 });
    const file = path.join(dir,'credentials.json');
    writeFileSync(file, JSON.stringify(pair), {mode:0o600});
    assert.deepEqual(bitifulCredentials({}, home), bitifulCredentials(pair));
    assert.throws(() => bitifulCredentials({ BITIFUL_ACCESS_KEY_ID: 'other' }, home), /成对/);
    chmodSync(file,0o644);
    assert.throws(() => bitifulCredentials({},home), /600/);
    chmodSync(file,0o600);
    writeFileSync(file,'private-fragment');
    assert.throws(() => bitifulCredentials({},home), err => !err.message.includes('private-fragment'));
});
