# 角色立绘的版权说明 · Art Assets Notice

本目录下的 16 张 PNG 是 **《狐拳 / Kitsune Clash》的角色立绘**（小狐狐 / 钢板，各 8 个姿势），版权归项目作者所有，未纳入仓库根目录 `LICENSE` 的 MIT 许可范围。

## 你可以做什么

- 在本项目里使用它们——克隆、fork、改玩法、改代码、自己编译着玩，随便。
- 截图、录视频、写文章介绍这个项目，随便。
- 拿去做非商业的学习示例、课堂演示，随便。

## 请不要做什么

- **单独提取这套立绘**用到你自己的游戏、产品或素材库里。
- 把它们打包进素材站、图包、NFT、AI 训练集再分发。
- 拿它们做商业用途（含商业项目里的美术资源、周边、广告素材）。

## 想换素材？

代码和美术是解耦的：`src/sprites.js` 按 `assets/sprites/<角色id>/<姿势名>.png` 的约定加载，姿势名固定为

```
idle  punch  kick  jump  cast  hurt  block  win
```

你只要用自己的图（保持同样的文件名、透明背景 PNG）替换掉，游戏直接就能跑。尺寸不必一致——`src/sprite-data.js` 会在加载时按实际宽高重新算锚点。

想加新角色，见仓库 README 的「目录结构」和 `src/characters.js` 里的角色定义。

## English

The 16 PNG files in this directory are the character artwork for *Kitsune Clash*. They are **copyright the author and are NOT covered by the MIT license** in the repository root.

You may use them as part of this project (fork it, modify the code, play it, screenshot it, write about it, use it in non-commercial teaching).

You may **not** extract the artwork on its own for use in another game or product, redistribute it as an asset pack, include it in a dataset, or use it commercially.

To swap in your own art, replace the files keeping the same names and layout — `src/sprites.js` loads them by convention and `src/sprite-data.js` recomputes the anchors at load time.
