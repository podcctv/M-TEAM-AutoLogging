// 首页和登录跳转时就会请求个人资料，等页面加载完再监听会错过响应。
const profiles = new WeakMap();

export function observeProfile(page) {
    page.on('response', response => {
        const request = response.request();
        if (request.isNavigationRequest() && response.frame() === page.mainFrame()) {
            profiles.delete(page);
            return;
        }
        if (request.method() === 'OPTIONS') return;
        const url = new URL(response.url());
        if (url.protocol !== 'https:' || !/(^|\.)m-team\.(cc|io)$/.test(url.hostname) ||
            !/^\/api\/member\/profile\/?$/.test(url.pathname)) return;

        // 每个页面只保留最近一次响应的统计字段，不保存原始个人资料。
        profiles.set(page, response.ok() ? response.json().then(parseProfile).catch(() => null) : null);
    });
}

export async function getProfile(page) {
    return await profiles.get(page) ?? null;
}

function formatBytes(value) {
    if (!/^\d+$/.test(String(value).trim())) return;
    let bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes < 0) return;
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) {
        bytes /= 1024;
        unit++;
    }
    return `${Number(bytes.toFixed(2))} ${units[unit]}`;
}

export function parseProfile(payload) {
    const data = payload?.data;
    if (String(payload?.code) !== '0' || typeof data?.username !== 'string' || !data.username.trim()) {
        return null;
    }

    const count = data.memberCount ?? {};
    const uploaded = formatBytes(count.uploaded);
    const downloaded = formatBytes(count.downloaded);
    let ratio = String(count.shareRate ?? '').trim();
    if (/^(?:inf(?:inity)?|∞)$/i.test(ratio)) ratio = '∞';
    if (ratio !== '∞' && !/^[\d,.]+$/.test(ratio)) ratio = '';
    if (!ratio && uploaded && downloaded) {
        if (Number(count.downloaded) > 0) {
            ratio = (Number(count.uploaded) / Number(count.downloaded)).toFixed(2);
        } else if (Number(count.uploaded) > 0) {
            ratio = '∞';
        }
    }

    return {
        username: data.username.trim(),
        uploaded,
        downloaded,
        ratio,
        bonus: /^-?[\d.,]+$/.test(String(count.bonus).trim()) ? String(count.bonus).trim() : '',
    };
}
