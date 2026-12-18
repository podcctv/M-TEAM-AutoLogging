import fs from 'node:fs';
import path from 'node:path';
import config from './config.js';

const shanghaiDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });

// 只记录已确认的登录。当天失败后重试成功，仍可接上昨天的记录。
export function recordLogin(username, now = new Date(), storagePath = config.STORAGE_PATH) {
    const directory = path.dirname(storagePath);
    const file = path.join(directory, 'login-streak.json');
    const today = shanghaiDate.format(now);
    const yesterday = shanghaiDate.format(now.getTime() - 86400000);
    const account = username.trim().toLowerCase();

    let previous;
    try {
        previous = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        if (error instanceof SyntaxError) {
            console.warn('⚠️ 连续登录记录损坏，将从第 1 天重新计算');
        } else if (error.code !== 'ENOENT') {
            throw error;
        }
    }

    let days = 1;
    if (previous?.account === account && Number.isSafeInteger(previous.days) && previous.days > 0) {
        if (previous.lastSuccessDate === today) return previous.days;
        if (previous.lastSuccessDate === yesterday) days = previous.days + 1;
    }

    fs.mkdirSync(directory, { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ account, lastSuccessDate: today, days }), { mode: 0o600 });
    fs.renameSync(temp, file);
    return days;
}
