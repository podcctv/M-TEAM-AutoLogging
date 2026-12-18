import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { checkLoginStatus } from '../src/auth.js';
import config from '../src/config.js';
import { observeProfile } from '../src/profile.js';
import { scrapeUserData } from '../src/scraper.js';

let browser;
before(async () => {
    config.MT_USERNAME = 'test_user';
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => browser?.close());

async function openPage(t, routes, url = config.MT_INDEX_URL) {
    const page = await browser.newPage();
    t.after(() => page.close());
    observeProfile(page);
    // 所有请求都在本地处理，不会向站点提交测试数据。
    await page.route('**/*', route => {
        const path = new URL(route.request().url()).pathname;
        const response = routes[path];
        if (!response) return route.abort();
        if (typeof response === 'string') {
            return route.fulfill({ contentType: 'text/html; charset=utf-8', body: response });
        }
        return route.fulfill(response);
    });
    await page.goto(url);
    return page;
}

test('捕获首页异步加载的个人资料，接口数据优先，页面补齐其余字段', async t => {
    const page = await openPage(t, {
        '/index': `<p>上传量：1 B 魔力值：100</p>
            <script>setTimeout(() => fetch('https://api.m-team.cc/api/member/profile?v=1', {method:'POST'}), 300)</script>`,
        '/api/member/profile': {
            headers: { 'Access-Control-Allow-Origin': '*' },
            json: { code: 0, data: {
                username: 'Test_User', memberCount: { uploaded: '2048', downloaded: 1024, shareRate: 2 },
            } },
        },
    });
    assert.equal(await checkLoginStatus(page), true);
    const data = await scrapeUserData(page);
    assert.equal(data.username, 'Test_User');
    assert.equal(data.uploaded, '2 KiB');
    assert.equal(data.downloaded, '1 KiB');
    assert.equal(data.ratio, '2');
    assert.equal(data.bonus, '100');
});

test('没有接口数据时只访问本人的资料链接，并保留首页信息', async t => {
    const page = await openPage(t, {
        '/index': `<a href="/userdetails/other">other</a>
            <a href="/userdetails/me">test_user</a>[退出] 魔力值 [使用]: 12.34`,
        '/userdetails/me': '<p>上傳量: 42 GiB 下載量: 0 B 分享率: ∞</p>',
    });
    assert.equal(await checkLoginStatus(page), true);
    const data = await scrapeUserData(page);
    assert.equal(new URL(page.url()).pathname, '/userdetails/me');
    assert.equal(data.username, 'test_user');
    assert.equal(data.bonus, '12.34');
    assert.equal(data.uploaded, '42 GiB');
    assert.equal(data.ratio, '∞');
});

test('登录表单、站外跳转及带标题的空页面均不能算作成功', async t => {
    const page = await openPage(t, {
        '/index': '<title>M-Team 首页</title><span class="avatar"></span>',
        '/login': '<input type="password">',
        '/elsewhere': '<title>M-Team</title><a href="/logout">退出</a>',
    });
    assert.equal(await checkLoginStatus(page), false);
    await page.goto(config.MT_LOGIN_URL);
    assert.equal(await checkLoginStatus(page), false);
    await page.goto('https://www.google.com/elsewhere');
    await assert.rejects(checkLoginStatus(page), /站外/);
});

test('另一账号的会话不能计入配置账号，切换页面后不复用旧资料', async t => {
    const page = await openPage(t, {
        '/index': '<script>fetch("/api/member/profile")</script>',
        '/api/member/profile': { json: { code: '0', data: { username: 'another' } } },
        '/profile': '<a href="/logout">退出</a>test_user[退出] 上传量：10 GB 下载量：2 GB 分享率：5 魔力值：0',
    });
    await assert.rejects(checkLoginStatus(page), /用户名与 MT_USERNAME 不一致/);
    await page.goto(config.MT_PROFILE_URL);
    assert.equal(await checkLoginStatus(page), true);
    assert.equal((await scrapeUserData(page)).username, 'test_user');
});
