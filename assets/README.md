# 角色立绘的来源与权利说明 · Art Assets Notice

本目录下的 16 张 PNG 是 **《狐拳 / Kitsune Clash》的角色立绘**（小狐狐 / 钢板，各 8 个姿势）。

## 出处

角色设定与原始参考图来自小红书博主：

- **原作者**：（待补充：小红书昵称）
- **原帖地址**：（待补充：帖子链接）

立绘是在这套参考图的基础上，用绘画模型生成、再按格斗游戏的需求重绘成 8 个姿势位的，不是原作者的原始作品。角色名（小狐狐 / 钢板）是本项目起的，不代表原作者的设定。

## 权利状态

**这套素材不适用任何开源许可证，版权归原作者所有。**

- 仓库根目录的 `LICENSE`（MIT）**只覆盖 `src/` 下的代码**，不覆盖本目录。
- 项目作者没有从原作者处取得可转授的许可，所以**本仓库不授予你对这套素材的任何使用权**——想用请自行联系原作者。
- 这些文件随仓库分发，仅为让 Demo 打开就能看到完整效果。

## 你可以做什么

- 克隆或 fork 下来**自己玩**、读代码、改代码、截图录像写文章介绍这个项目。
- 打算长期公开使用或商用，请先联系上面的原作者。

## 请不要做什么

- **单独把这套立绘提取出来**用到你自己的游戏、产品或素材库里。
- 打包进素材站、图包、NFT、AI 训练集再分发。
- 用于商业用途（含商业项目里的美术资源、周边、广告素材）。
- 抹掉出处和署名后二次发布。

这几条不是项目作者在主张权利，而是替原作者说的，也是这个圈子里的基本礼貌。

## 想换素材？

代码和美术是解耦的：`src/sprites.js` 按 `assets/sprites/<角色id>/<姿势名>.png` 的约定加载，姿势名固定为

```
idle  punch  kick  jump  cast  hurt  block  win
```

你只要用自己的图（保持同样的文件名、透明背景 PNG）替换掉，游戏直接就能跑。尺寸不必一致——`src/sprite-data.js` 会在加载时按实际宽高重新算锚点。

仓库不带素材也能跑：`src/render.js` 里有一套程序化矢量角色，立绘加载失败时自动接管。

想加新角色，见仓库 README 的「目录结构」和 `src/characters.js` 里的角色定义。

## English

The 16 PNG files in this directory are the character artwork for *Kitsune Clash*.

**Source** — the character design and reference art come from a Xiaohongshu (RED) creator. See the Acknowledgements section in the repository README for the credit and the link to the original post.

**Rights** — this artwork is **not released under any open-source license**. Copyright remains with the original creator. The MIT license in the repository root covers the source code under `src/` only. The project author holds no right to sublicense this artwork, so **this repository grants you no permission to reuse it**; contact the original creator instead. The files are bundled solely so the demo renders out of the box.

Please do not extract the artwork for use in another game or product, redistribute it as an asset pack, include it in a dataset, or use it commercially. These terms are stated on behalf of the original creator, not asserted by the project author.

To swap in your own art, replace the files keeping the same names and layout — `src/sprites.js` loads them by convention and `src/sprite-data.js` recomputes the anchors at load time.
