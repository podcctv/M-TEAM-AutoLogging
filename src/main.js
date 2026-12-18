/**
 * M-TEAM 自动化助手 - 主入口
 * 
 * 功能:
 * 1. 随机延迟启动 (模拟真人行为)
 * 2. 登录 M-TEAM (处理设备验证和 2FA)
 * 3. 记录连续登录天数，抓取用户数据
 * 4. 持久化会话并发送 Telegram 通知
 */

import config, { validateConfig } from './config.js';
import auth from './auth.js';
import scraper from './scraper.js';
import telegram from './telegram.js';
import { recordLogin } from './streak.js';

/**
 * 随机延迟函数
 * 模拟真人非准点登录行为
 */
async function randomDelay() {
    // 检查是否跳过延迟
    if (process.env.SKIP_DELAY === 'true') {
        console.log('ℹ️ 已设置跳过随机延迟');
        return;
    }

    const maxDelay = config.RANDOM_DELAY_MAX; // 最大 45 分钟
    const delay = Math.floor(Math.random() * maxDelay);
    const minutes = Math.floor(delay / 60000);
    const seconds = Math.floor((delay % 60000) / 1000);

    console.log(`⏳ 随机延迟: ${minutes} 分 ${seconds} 秒`);

    // 在 GitHub Actions 中启用随机延迟
    if (process.env.GITHUB_ACTIONS === 'true') {
        await new Promise(resolve => setTimeout(resolve, delay));
        console.log('✅ 延迟完成，开始执行');
    } else {
        console.log('ℹ️ 本地环境，跳过随机延迟');
    }
}

// 调度器
import schedule from 'node-schedule';

// 任务锁，防止多个任务同时运行
let isTaskRunning = false;

/**
 * 核心任务逻辑
 */
async function runTask() {
    // 检查任务锁
    if (isTaskRunning) {
        console.log('⚠️ 任务正在运行中，跳过本次触发');
        return;
    }

    isTaskRunning = true;

    console.log('='.repeat(50));
    console.log('🚀 任务开始执行');
    console.log(`⏰ 当前时间: ${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
    console.log('='.repeat(50));

    let browser = null;
    let screenshotPath;

    try {
        // 验证配置
        validateConfig();

        // 随机延迟 (仅在 CRON 模式下跳过第一次执行的延迟? 或者每次都延迟?)
        // 在 Docker 守护进程模式下，调度器会准点触发，我们可以在这里加随机延迟
        await randomDelay();

        // 执行登录
        console.log('\n📍 步骤 1: 登录 M-TEAM');
        const loginResult = await auth.login();

        if (!loginResult.success) {
            screenshotPath = loginResult.screenshotPath;
            throw new Error(loginResult.error);
        }

        browser = loginResult.browser;
        const { page, context } = loginResult;
        const loginTime = new Date();
        let days;
        try {
            days = recordLogin(config.MT_USERNAME, loginTime);
            console.log(`🔥 连续登录成功 ${days} 天`);
        } catch (error) {
            console.error('⚠️ 连续登录记录保存失败:', error.message);
        }

        // 抓取用户数据
        console.log('\n📍 步骤 2: 抓取用户数据');
        const userData = await scraper.scrapeUserData(page);

        // 通知失败也不影响已经登录的会话与天数。
        console.log('\n📍 步骤 3: 保存登录状态');
        try {
            await auth.saveSessionState(await context.storageState());
        } catch (error) {
            console.error('⚠️ 状态保存失败:', error.message);
        }

        console.log('\n📍 步骤 4: 发送 Telegram 通知');
        await telegram.sendSuccessReport(userData, days, loginTime);

        console.log('\n🎉 本次任务执行成功');

    } catch (error) {
        console.error('\n❌ 执行失败:', error.message);
        // 浏览器交给任务时已经验证了登录，后续错误不能再报成登录失败。
        if (browser) return;
        try {
            await telegram.sendErrorNotice(error.message, screenshotPath);
        } catch (notifyError) {
            console.error('⚠️ 发送错误通知失败:', notifyError.message);
        }
    } finally {
        // 关闭浏览器
        if (browser) {
            await auth.closeBrowser(browser);
        }
        // 释放任务锁
        isTaskRunning = false;
    }
}

/**
 * 主入口
 */
async function main() {
    console.log('M-TEAM AutoLogging Docker Daemon Started');

    // 检查是否配置了 CRON 表达式
    // 默认每天上午 9 点: '0 9 * * *'
    const cronExp = process.env.CRON_EXPRESSION;

    if (cronExp) {
        console.log(`📅 定时任务模式已启动: ${cronExp}`);

        // 调试模式：启动即运行
        if (config.RUN_ON_START) {
            console.log('🚀 检测到 RUN_ON_START=true，正在立即执行一次任务...');
            await runTask();
        }

        console.log('⏳ 等待下一次执行...');

        // 立即执行一次 (可选，防止部署后要等很久)
        // await runTask(); 

        schedule.scheduleJob(cronExp, () => {
            runTask();
        });

        // 保持进程活跃
        process.stdin.resume();

        // 优雅退出
        const signals = ['SIGINT', 'SIGTERM', 'SIGQUIT'];
        signals.forEach(signal => {
            process.on(signal, () => {
                console.log(`\n🛑 收到 ${signal}，正在停止...`);
                schedule.gracefulShutdown().then(() => process.exit(0));
            });
        });

    } else {
        // 一次性运行模式 (如果不设 CRON)
        console.log('🚀 一次性运行模式');
        await runTask();
    }
}

main().catch(error => {
    console.error('💥 主进程错误:', error);
    process.exit(1);
});
