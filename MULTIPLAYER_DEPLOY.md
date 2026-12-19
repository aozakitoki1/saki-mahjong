# 天才麻将少女（SakiPL）跨网联机与免费部署指南

本项目的后端服务端（`server/index.ts`）已升级为**单端口一体化服务**：只要运行一个端口（默认 `8787`，云平台会自动注入 `PORT`），就能同时提供：
- 打包后的前端网页（`dist/`）
- 实时 WebSocket 联机通道（`/ws`，内置 25 秒防断线心跳）
- 健康检查接口（`/healthz`）
- 房间一键邀请链接（`https://你的网址/?room=6位房号`，朋友点开自动填入房号）

---

## 方式一：免费部署到 Render（免绑信用卡、朋友随时点开即玩）

1. 在 GitHub 上新建一个仓库（公开或私有均可），把本项目推送到 GitHub。
2. 用 GitHub 账号登录 [Render](https://render.com/)（无需绑定信用卡）。
3. 点击右上角 **New +** → 选择 **Blueprint**（或 **Web Service**）：
   - 如果选 **Blueprint**：直接选中你的 GitHub 仓库，Render 会自动识别根目录下的 `render.yaml` 配置，点 **Apply** 即可全自动构建上线。
   - 如果手动选 **Web Service**：
     - **Runtime**：`Node`
     - **Build Command**：`npm install && npm run build`
     - **Start Command**：`npm start`
     - **Health Check Path**：`/healthz`
     - **Instance Type**：选择 **Free**
4. 等 2~3 分钟构建完成，顶部会生成一个公网网址（例如 `https://saki-mahjong.onrender.com`）。
5. 打开网址 → 点「好友联机」→「创建友人房」→ 点 **「复制邀请链接」** 发给朋友即可！

> **提示**：Render 免费档在 15 分钟无人访问时会自动休眠，下次首位打开网页的玩家等待约 30~60 秒即可唤醒；进入牌桌后服务端会自动保活，打牌期间不会断开。

---

## 方式二：本机单端口 + 内网穿透（不用传 GitHub、临时约局最快）

1. 在项目目录打开终端，执行一条命令同时打包并启动单端口服务：
   ```bash
   npm run serve
   ```
   看到输出 `Unified HTTP+WS server listening on http://0.0.0.0:8787` 即成功。
2. 用任意内网穿透工具把本地的 `http://127.0.0.1:8787` 映射到公网：
   - **Cloudflare Tunnel（免注册免费）**：安装 `cloudflared` 后运行：
     ```bash
     cloudflared tunnel --url http://127.0.0.1:8787
     ```
     终端会输出一个 `https://xxxx.trycloudflare.com` 公网链接，发给好友即可直接开打！
   - **樱花穿透 (SakuraFrp) / 花生壳**：新建一条 HTTP/HTTPS 隧道指向本机 `127.0.0.1:8787`。

---

## 方式三：虚拟局域网（国内延迟最低、最稳）

1. 你和好友都安装 **蒲公英**、**Tailscale** 或 **ZeroTier** 并加入同一个虚拟组网。
2. 房主电脑运行 `npm run serve`（端口 `8787`）。
3. 好友浏览器访问 `http://房主的虚拟局域网IP:8787` 即可直连进房。

---

## 关于自定义立绘的小说明

按照 `AGENTS.md` 规范，图片不进入 Git 仓库。如果部署到云端后想在牌桌上显示角色立绘：
- 每位玩家都可以直接在网页里点 **「雀士档案」** 为对应角色上传本地图片（仅保存在自己浏览器内存中，完全隐私安全）；
- 如果是在本机用 `npm run serve` + 内网穿透/局域网，把立绘放到 `public/assets/media/portraits/{角色ID}.png` 后再执行 `npm run serve`，同桌玩家也能直接看到你配置好的立绘。
