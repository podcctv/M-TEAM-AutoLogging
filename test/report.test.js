import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProfile } from '../src/profile.js';
import { parsePageText } from '../src/scraper.js';
import { formatSuccessReport } from '../src/telegram.js';

function profile(memberCount) {
    return parseProfile({ code: '0', data: { username: 'test_user', memberCount } });
}

const now = new Date('2026-12-18T01:00:06Z');

test('解析个人资料并生成 Telegram 消息，保留精度和 Markdown 特殊字符', () => {
    const data = profile({
        uploaded: String(1.5 * 1024 ** 4),
        downloaded: 128 * 1024 ** 3,
        shareRate: '12.000',
        bonus: '68557.10',
    });
    const report = formatSuccessReport(data, 7, now);
    for (const expected of ['test\\_user', '连续登录成功:* 7 天', '1.5 TiB', '128 GiB', '12.000', '68557.10', '09:00:06']) {
        assert.ok(report.includes(expected), report);
    }
    assert.doesNotMatch(report, /Unknown|N\/A|⚠️/);
});

test('零流量、零魔力和零分享率都是有效值', () => {
    const data = profile({ uploaded: 0, downloaded: '0', shareRate: 0, bonus: 0 });
    assert.deepEqual(data, {
        username: 'test_user', uploaded: '0 B', downloaded: '0 B', ratio: '0', bonus: '0',
    });
    assert.doesNotMatch(formatSuccessReport(data, 1, now), /⚠️/);
});

test('接口未给分享率时按原始字节数计算，支持无穷大', () => {
    assert.equal(profile({ uploaded: '100', downloaded: '3' }).ratio, '33.33');
    assert.equal(profile({ uploaded: 1, downloaded: 0 }).ratio, '∞');
    assert.equal(profile({ shareRate: 'Infinity' }).ratio, '∞');
});

test('资料不完整时明确提示缺失项，不虚构数据或天数', () => {
    const report = formatSuccessReport(profile({ uploaded: 1024, downloaded: null }), undefined, now);
    assert.match(report, /1 KiB/);
    assert.match(report, /未获取到下载量、分享率、魔力值/);
    assert.match(report, /记录保存失败/);
    assert.doesNotMatch(report, /Unknown|N\/A|undefined|NaN/);
});

test('过期会话和空响应不能证明登录成功', () => {
    assert.equal(parseProfile({ code: 1, data: { username: 'test_user' } }), null);
    assert.equal(parseProfile({ code: '0', data: {} }), null);
    assert.equal(parseProfile(null), null);
});

test('从简体、繁体和英文页面补充数据，兼容多行与二进制单位', () => {
    const data = parsePageText('测试.user-1 [登出]\n分享率：58.87 上傳量: 48.74 TiB 下載量:\n847.79 GB\n魔力值 [使用]: 68,557.1 / 時魔 29.157');
    assert.equal(data.username, '测试.user-1');
    assert.equal(data.ratio, '58.87');
    assert.equal(data.uploaded, '48.74 TiB');
    assert.equal(data.downloaded, '847.79 GB');
    assert.equal(data.bonus, '68,557.1');
    assert.equal(data.bonusPerHour, '29.157');
    assert.equal(parsePageText('上传量：0 B 下载量：0 B 分享率：∞').ratio, '∞');
    assert.equal(parsePageText('Uploaded: 21.2 PiB Downloaded: 1 MiB').uploaded, '21.2 PiB');
});
