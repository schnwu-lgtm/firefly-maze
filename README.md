# 萤火迷宫 · 网页版（Firefly Maze Web）

基于原版 Python/Pygame 大作业《萤火迷宫》1:1 规则移植的纯静态 HTML5 / Canvas 2D / Web Audio 网页版。无需安装 Python 或任何运行环境，打开浏览器输入网址即可在电脑、平板或手机上直接游玩。

## 本地预览

在项目根目录运行任意静态服务器（例如）：

```bash
python -m http.server 4173
```

然后打开浏览器访问 `http://127.0.0.1:4173`。

## 免费发布成公网网址（分享给全班同学）

本项目为**纯静态网页**（零后端、零打包步骤），任选一种方式 1 分钟即可生成公网链接：

1. **Cloudflare Pages / EdgeOne Pages / Netlify Drop（最简单，免命令行）**
   - 直接把整个 `FireflyMaze-Web` 文件夹拖拽上传，即可获得一个免费 `https://...` 网址发到班级群。
2. **GitHub Pages（最稳定）**
   - 新建一个公开仓库并上传本文件夹内容，在仓库 `Settings → Pages` 中选择 `main` 分支根目录保存即可。
3. **局域网临时试玩**
   - 在本机运行 `python -m http.server 4173 --bind 0.0.0.0`，同一 Wi-Fi / 校园网下的同学访问 `http://<你的局域网IP>:4173` 即可打开。
