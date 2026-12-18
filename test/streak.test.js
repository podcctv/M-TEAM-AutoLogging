import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { recordLogin } from '../src/streak.js';

function tempStorage(t) {
    fs.mkdirSync('tmp', { recursive: true });
    const dir = fs.mkdtempSync('tmp/streak-');
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    return path.join(dir, 'data', 'session.json');
}

test('按上海自然日统计，跨年、当天重试和中断后重新计数', t => {
    const file = tempStorage(t);
    const login = time => recordLogin('tester', new Date(time), file);
    assert.equal(login('2026-12-31T15:59:59Z'), 1);
    assert.equal(login('2026-12-31T16:00:00Z'), 2);
    assert.equal(login('2027-01-01T15:00:00Z'), 2);
    assert.equal(login('2027-01-02T01:00:00Z'), 3);
    // 1 月 3 日没有任何成功登录。
    assert.equal(login('2027-01-04T01:00:00Z'), 1);
    assert.equal(login('2027-01-05T01:00:00Z'), 2);
    assert.equal(fs.existsSync(file), false);
    assert.equal(recordLogin('another', new Date('2027-01-05T02:00:00Z'), file), 1);
});

test('会话更新不影响天数，损坏的记录也不会阻止登录', t => {
    const file = tempStorage(t);
    const login = time => recordLogin('tester', new Date(time), file);
    assert.equal(login('2028-02-28T09:00:00+08:00'), 1);
    fs.writeFileSync(file, '{}');
    assert.equal(login('2028-02-29T09:00:00+08:00'), 2);
    assert.equal(login('2028-03-01T09:00:00+08:00'), 3);
    fs.writeFileSync(path.join(path.dirname(file), 'login-streak.json'), '{');
    assert.equal(login('2028-03-02T09:00:00+08:00'), 1);
    assert.equal(fs.readFileSync(file, 'utf8'), '{}');
});
