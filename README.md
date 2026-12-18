# M-TEAM 自动化登录助手 (Docker 版)

[![Docker Build](https://github.com/podcctv/M-TEAM-AutoLogging/actions/workflows/docker-build.yml/badge.svg)](https://github.com/podcctv/M-TEAM-AutoLogging/actions/workflows/docker-build.yml)

基于 Playwright 的 M-TEAM 自动化登录与数据抓取工具，支持 Docker 部署和 2FA 验证。

## ✨ 功能特点

- 🐳 **Docker 部署**: 开箱即用，支持长期运行
- 🔐 **智能验证**: 自动处理 2FA 验证码交互 (通过 Telegram Bot)
- 💾 **会话保持**: 本地持久化 Session，实现免登录
- 🤖 **定时任务**: 内置 CRON 调度器，每天定时执行
- 📱 **消息通知** 在 Telegram 显示用户名、上传量、下载量、分享率和魔力值
- 🔥 **连续登录** 按北京时间统计连续成功天数，重启容器后保留记录

---

## 🚀 快速开始

### 1. 获取代码

```bash
git clone https://github.com/podcctv/M-TEAM-AutoLogging.git
cd M-TEAM-AutoLogging
```

### 2. 准备工作

你需要准备以下信息：

| 信息 | 获取方式 |
| :--- | :--- |
| M-TEAM 账号密码 | 你的 M-TEAM 登录凭证 |
| Telegram Bot Token | 向 [@BotFather](https://t.me/BotFather) 申请 |
| Telegram User ID | 向 [@userinfobot](https://t.me/userinfobot) 获取 |

### 3. 配置环境变量

复制示例配置文件并编辑：

```bash
cp .env.example .env
nano .env  # 或用其他编辑器
```

填入你的配置信息。

### 4. Docker 部署

默认使用 GitHub Container Registry 发布的 `ghcr.io/podcctv/m-team-autologging:latest`。从旧版 `build: .` 配置切换时，在原目录更新 `docker-compose.yml`，保留 `.env` 和 `./data`。

```bash
# 拉取最新镜像并启动
docker compose up -d --pull always

# 确认正在运行的镜像并查看日志
docker inspect --format '{{.Config.Image}}' mteam-bot
docker compose logs -f mteam-bot
```

如果已经手动拉取了镜像，可以直接运行 `docker compose up -d --pull never`。需要从本地源码构建时，将服务的 `image:` 行替换为 `build: .`，再执行 `docker compose up -d --build`。

### 5. 初次运行 (2FA)

初次运行会触发 2FA 验证：

1. Telegram Bot 会发送验证码请求
2. 直接回复 6 位数字验证码
3. 登录成功后，Session 会自动保存，下次无需再验证

---

## 🛠️ 详细配置

### 环境变量说明

| 变量名 | 说明 | 默认值 | 必填 |
| :--- | :--- | :--- | :--- |
| `MT_USERNAME` | M-TEAM 用户名 | - | ✅ |
| `MT_PASSWORD` | M-TEAM 密码 | - | ✅ |
| `TG_BOT_TOKEN` | Telegram Bot Token | - | ✅ |
| `TG_USER_ID` | Telegram User ID | - | ✅ |
| `CRON_EXPRESSION` | 定时任务 (分 时 日 月 周) | `0 9 * * *` | ❌ |
| `RANDOM_DELAY_MAX` | 随机延迟 (毫秒) | `2700000` | ❌ |
| `RUN_ON_START` | 启动时立即运行 | `false` | ❌ |
| `SKIP_DELAY` | 跳过随机延迟 | `false` | ❌ |

### 🐞 调试模式

初次使用建议开启，方便验证配置：

```bash
# 编辑 .env 文件，设置:
RUN_ON_START=true
SKIP_DELAY=true
```

这样容器启动后会立即执行一次任务，无需等待定时时间。

---

## 📂 数据持久化

| 目录/文件 | 说明 |
| :--- | :--- |
| `./data/session.json` | 浏览器 Session (Cookie + LocalStorage) |
| `./data/login-streak.json` | 当前账号、上次成功日期和连续登录天数 |

若设置了 `STORAGE_PATH`，连续登录记录会保存在会话文件所在目录。更新容器时请保留 `./data` 挂载，不要公开或提交本地会话文件。

### 连续登录如何计算

- 以北京时间零点为界。首次成功记 1 天，同一天多次登录只计一次。已保存的会话通过站点验证也算成功。
- 当天失败后重试成功仍可延续记录。如果一整天没有成功登录，下一次成功从 1 天重新计算。更换账号或清空记录也会重新开始。
- 只统计本程序确认成功的日期。更新前的历史记录和手动登录无法补计。Telegram 发送失败不影响已保存的天数。

### 个人资料与通知

程序读取网页在登录时收到的个人资料响应，并从首页和本人的资料页补充缺少的字段，无需额外配置 API Key。若部分统计暂时不可用，通知会列出缺失项。若站点跳转到其他域名，或无法确认登录状态，本次不会增加天数。请先在运行程序的网络环境中确认能正常打开 M-TEAM 首页。

---

## 🔧 常用命令

```bash
# 启动
docker compose up -d

# 停止
docker compose down

# 查看日志
docker logs -f mteam-bot

# 更新到最新发布的镜像
docker compose up -d --pull always

# 进入容器调试
docker exec -it mteam-bot /bin/bash
```

---

## ❓ 常见问题

### Q: 为什么 `RUN_ON_START` 不生效？

A: 确认 `.env` 中设置了 `RUN_ON_START=true`，然后执行 `docker compose up -d --force-recreate`，让容器重新读取配置。

### Q: 2FA 验证码总是超时？

A: 确保 Telegram Bot Token 和 User ID 配置正确，且 Bot 已经和你的账号有过对话。

### Q: Session 保存失败？

A: 检查 `./data` 目录权限，确保容器有写入权限。

---

## 📄 License

MIT

---

**免责声明**: 本项目仅供学习交流使用，请勿用于非法用途。
