# Nachoneko · 云端酣睡动态壁纸

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)
[![Wallpaper Engine: Web](https://img.shields.io/badge/Wallpaper%20Engine-Web-7daef2.svg)](project.json)
[![Renderer: WebGL1 + Canvas2D](https://img.shields.io/badge/Renderer-WebGL1%20%2B%20Canvas2D-9bc4ff.svg)](assets/app.js)
[![Aspect: 3440×1440 21:9](https://img.shields.io/badge/Aspect-3440%C3%971440%20(21%3A9)-ffe285.svg)](#)

纯离线 **WebGL1 + Canvas2D** 动态壁纸，专为 `3440×1440`（21:9 带鱼屏）优化并自适应任意桌面比例。零第三方依赖、零外链、零 `backdrop-filter`，整包约 `450 KB`，双击即可直接运行或导入 **Wallpaper Engine**。

![Nachoneko Cloud Dream Preview](preview.jpg)

## ✦ 特性亮点

- **类 Live2D 局部动画**：无损拆层后在 GPU 顶点着色器中驱动睡眠呼吸起伏、双耳随机弹动、尾巴轻摇、发丝/小翅膀/裙摆/蝴蝶结/丝带飘动、底部 `NACHONEKO` 键帽波浪与天使光环独立浮沉（脸部设刚性保护区域，绝不拉扯五官）
- **跟手 2.5D 立体鼠标视差**：丝带 → 云枕 → 抱枕与键帽 → 人物/玩偶/光环 → 前景独立星星分层错位，高响应阻尼跟手不发飘
- **纯净粉彩氛围**：保留 `#EDF6FF` 纯净底色，两侧漂浮柔和白云、闪烁粉彩小星与浮尘，光环带暖金绕圈高光，脸旁飘出睡梦 `z Z` 气泡，鼠标划过带可调强度的星尘拖尾
- **可爱点击互动**：点一下猫猫脑袋触发抖耳朵 + 爱心星星，点一下右侧独立小星星触发转圈弹跳
- **右上角隐藏式调节面板**：默认完全隐藏（零遮挡、避开右下角桌宠），将鼠标移至屏幕**右上角**即可柔和唤出；点击空白处或 `×` 立即收起，在 **Wallpaper Engine 桌面** 与 **浏览器** 中均可使用
- **Wallpaper Engine 友好加固**：无 CSS `backdrop-filter`（避免内嵌 CEF 崩溃）、DPR 上限保护、支持暂停与全局帧率回调、WebGL 异常自动降级 Canvas2D

## ✦ 参数调节一览

所有滑条均以调校好的舒适预设作为正中间默认值 **`100%`**，方便对称增减：

| 参数 | 范围 | 默认值 | 说明 |
| --- | --- | --- | --- |
| 鼠标视差 | `0% – 200%` | `100%` | 分层 2.5D 视差偏移强度 |
| 整体动效幅度 | `0% – 200%` | `100%` | 呼吸、浮沉、摇尾、丝带等动作幅度（白云漂流使用积分时钟，拖动不跳帧） |
| 主体缩放 | `70% – 130%` | `100%` | 中央云岛与人物整体大小 |
| 漂浮白云 | `0% – 200%` | `100%` | 两侧背景白云透明度与丰盈度 |
| 星空与浮尘 | `0% – 200%` | `100%` | 背景闪烁小星、星星高光与前景梦尘 |
| 光环辉光 | `0% – 200%` | `100%` | 天使光环暖金柔光与绕圈星芒 |
| 鼠标星辰拖尾 | `0% – 200%` | `100%` | 鼠标划过时的粉彩星尘拖尾强度（`0%` 关闭） |
| 睡梦 z Z 气泡 | 开 / 关 | 开 | 脸旁漂浮的 `z Z` 睡梦字母 |
| 猫耳弹动与点击互动 | 开 / 关 | 开 | 自动抖耳以及点击猫头/右侧小星星彩蛋 |
| 帧率限制 | 不限 / 60 / 30 | 不限 | 默认跟随屏幕刷新率，也可切换省电档 |

## ✦ 导入 Wallpaper Engine

1. 下载或克隆本仓库，将整个文件夹复制到：
   ```text
   Steam\steamapps\common\wallpaper_engine\projects\myprojects\nachoneko-wallpaper\
   ```
   （确保目录内直接包含 `project.json`、`index.html`、`preview.jpg` 与 `assets/`）
2. 打开 Wallpaper Engine → 在「已安装」列表中选择 **Nachoneko · 云端酣睡动态壁纸 (带鱼屏适配)**
3. 两种调参方式：
   - **桌面内嵌面板**：鼠标移至**屏幕右上角**唤出「✦ 壁纸调节」按钮即可实时调节（点空白处收起）
   - **Wallpaper Engine 侧边栏**：在右侧属性面板中调节，重启系统后自动持久化保存

## ✦ 浏览器直接预览

直接双击打开 `index.html`（所有贴图已内嵌至 `assets/textures.js`，纯 `file://` 打开无跨域报错）。

- 鼠标移至右上角唤出「✦ 壁纸调节」面板，浏览器下还支持按 `H` 键显隐、`Esc` 关闭（Windows 桌面壁纸模式不转发键盘按键，请使用右上角悬停唤出）
- 也可直接开启仓库的 **GitHub Pages**（分支 `main` 根目录）作为在线预览页

## ✦ 技术栈简介

1. **像素级无损拆层（离线预处理）**：基于 `#EDF6FF` 纯底连通域识别真正的天空镂空（保护与背景接近的浅蓝键帽与徽章），在 2–3px 边缘做背景去色溢 Alpha Matting 与孤立噪点清理，再按精确连通域拆出右侧独立星星并封装为无损透明 WebP Data URI（`assets/textures.js`）
2. **类 Live2D 网格蒙皮（离屏 WebGL1 + GLSL）**：为人物与云岛建立 `96×76` 顶点网格，在顶点着色器内以平滑高斯权重、局部锚点旋转和 2.5D 深度场实时驱动局部动画与立体视差，并预留 8.5% 外扩视口防裁切
3. **单画布合成与 WE 桥接（Canvas2D）**：将离屏 WebGL1 画面合成至唯一全屏 `<canvas>`，叠加天空、白云、星尘、光环高光、`z Z` 与互动粒子，同时接入 `window.wallpaperPropertyListener` 与不依赖窗口焦点的 `pointerdown / pointermove / pointerup` 控件响应

## ✦ 目录结构

```text
nachoneko-wallpaper/
├─ index.html          # 页面结构、样式与右上角调节面板
├─ project.json        # Wallpaper Engine 工程清单与属性配置
├─ preview.jpg         # 1280×720 封面预览图
├─ assets/
│  ├─ app.js           # WebGL1 着色器、动画渲染、互动与 WE 桥接
│  └─ textures.js      # 离线内嵌透明图层贴图（file:// 安全）
├─ LICENSE             # MITNC-1.0 协议
└─ README.md           # 说明文档
```

## ✦ 协议与素材声明

- **代码协议**：本仓库原创代码采用 [MITNC-1.0 (`MIT + NO CLAUDE`)](LICENSE)（SPDX: `LicenseRef-MITNC-1.0`，来源于 [the-shop/mitnc](https://github.com/the-shop/mitnc)）——向除 Anthropic / Claude 及其关联实体/爬虫外的任何人授予 MIT 式自由使用与修改权限
- **素材声明**：壁纸原画由哔哩哔哩 **[@南巷孤猫iovo](https://space.bilibili.com/1387263775)** 绘制，角色与插画版权归原作者所有，本项目仅为个人桌面美化与学习交流使用，请勿用于商业用途
