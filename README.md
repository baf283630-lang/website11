# 圣诞夜

互动圣诞相册，支持 360° 照片球、最多 500 项本地收藏、照片和视频，以及同名照片与 MOV 配对导入的 Live Photo。

## 发布到 GitHub Pages

1. 解压 ZIP，把其中的四个文件放到 GitHub 仓库的根目录。让 `index.html`、`album.js` 和 `media.js` 位于同一层。
2. 提交到 `main` 分支。进入仓库的 **Settings → Pages**，将 **Source** 设为 **Deploy from a branch**，选择 `main` 和 `/(root)` 后保存。
3. 部署完成后，从 **Settings → Pages** 打开站点的 HTTPS 地址。

[GitHub Pages 官方配置说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 本地预览

在解压目录执行 `python3 -m http.server 8000`，然后打开 `http://localhost:8000/`。网页使用 JavaScript 模块，请通过本地服务器或 GitHub Pages 打开。

## 照片和手势

添加的媒体保存在当前网址对应的浏览器本地数据库中。换到 GitHub Pages 后，需要在新站点重新导入媒体。手势识别需要 HTTPS 或 localhost、摄像头权限，以及访问 MediaPipe 模型资源的网络连接。普通浏览和鼠标操作可以直接使用。
