import config from './config.js';
import { getProfile } from './profile.js';

// 兼容简体、繁体和英文页面，以及 GB、GiB 等不同的容量单位。
export function parsePageText(text) {
    const match = pattern => text.match(pattern)?.[1].trim().replace(/\s+/g, ' ');
    const ratio = match(/(?:分享率|分享比|(?:share\s*)?ratio)[：:\s]*([\d.,]+|∞|inf(?:inity)?|無限|无限)/i);
    return {
        username: match(/([^\s\[【]+)\s*[\[【]\s*(?:退出|登出|注销|註銷|log\s*out)\s*[\]】]/i)
            || match(/(?:用[户戶]名|username)[：:\s]+([^\s]+)/i),
        uploaded: match(/(?:上[传傳]量?|uploaded)[：:\s]*([\d.,]+\s*(?:[KMGTPE]i?B?|B))/i),
        downloaded: match(/(?:下[载載]量?|downloaded)[：:\s]*([\d.,]+\s*(?:[KMGTPE]i?B?|B))/i),
        ratio: /^(inf|無限|无限)/i.test(ratio) ? '∞' : ratio,
        bonus: match(/(?:魔力[值点點]?|bonus(?: points)?)(?:\s*\[使用\])?[：:\s]*([\d.,]+)/i),
        bonusPerHour: match(/[時时]魔[：:\s]*([\d.,]+)/),
        level: match(/等[级級][：:\s]*([^\n]+)/),
        btClient: match(/((?:qBittorrent|uTorrent|Transmission|Deluge|BitComet)(?:[\/ ]+[\d.]+)?)/i),
        ipv4: match(/IPv4[：:\s]*([0-9.*]+)/i),
        ipv6: match(/IPv6[：:\s]*([A-Fa-f0-9:.*]+)/i),
        seedTime: match(/做[种種][时時][间間][：:\s]*([^\n]+)/),
        downloadTime: match(/下[载載][时時][间間][：:\s]*([^\n]+)/),
    };
}

async function readPage(page, username) {
    const snapshot = await page.evaluate(account => {
        const links = document.querySelectorAll('a[href*="userdetails"], a[href="/profile"]');
        const ownLink = Array.from(links).find(link =>
            link.origin === location.origin && link.innerText.trim().toLowerCase() === account.toLowerCase());
        const level = document.querySelector('img[src*="class"], img[class*="rank"]');
        const inbox = document.querySelector('a[href*="messages"], a[href*="inbox"]');
        return {
            text: document.body.innerText,
            detailsUrl: ownLink?.href,
            username: ownLink?.innerText.trim(),
            level: level?.alt || level?.title,
            hasNewMessage: /\([1-9]\d*\)/.test(inbox?.textContent),
        };
    }, username);
    const data = parsePageText(snapshot.text);
    // 相邻的行内元素可能把导航文字拼进用户名，优先使用本人的链接。
    data.username = snapshot.username || data.username;
    if (!username.includes('@') && data.username?.toLowerCase() !== username.toLowerCase()) {
        data.username = username;
    }
    data.level ||= snapshot.level;
    data.hasNewMessage = snapshot.hasNewMessage;
    return { data, detailsUrl: snapshot.detailsUrl };
}

function fillMissing(target, source) {
    for (const [key, value] of Object.entries(source ?? {})) {
        if (!target[key] && value) target[key] = value;
    }
}

// 优先使用当前账号的 profile 响应，页面只能补充缺失的字段。
export async function scrapeUserData(page) {
    const data = { ...await getProfile(page) };
    const account = data.username || config.MT_USERNAME;
    try {
        const home = await readPage(page, account);
        fillMissing(data, home.data);

        // 不点击首页出现的第一位用户，避免误读他人资料。
        const missingStats = !data.uploaded || !data.downloaded || !data.ratio || !data.bonus;
        const detailsUrl = home.detailsUrl || (missingStats && config.MT_PROFILE_URL);
        if (detailsUrl && detailsUrl !== page.url()) {
            await page.goto(detailsUrl, { waitUntil: 'networkidle', timeout: 15000 });
            const url = new URL(page.url());
            if (url.origin === config.MT_BASE_URL && !url.pathname.startsWith('/login')) {
                const profile = await getProfile(page);
                if (profile?.username.toLowerCase() === account.toLowerCase()) fillMissing(data, profile);
                const details = await readPage(page, account);
                fillMissing(data, details.data);
            }
        }
    } catch (error) {
        // 详情页超时不应抹掉已经拿到的统计，也不改变已验证的登录结果。
        console.warn('⚠️ 未能补全页面资料:', error.message);
    }
    data.username ||= account;
    return data;
}

export default { scrapeUserData };
