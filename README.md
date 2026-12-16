# 黑雨：安魂曲

简体中文 | [English](./README.en.md)

**黑雨：安魂曲（BLACK RAIN · REQUIEM）** 是一款基于 Solid.js、TypeScript、Three.js 与 ew-solid-ui 的第一人称波次生存射击游戏。

雨夜中的旧城已被感染者占据。你驻守在旧邮局街，使用 VXR-30 全自动步枪、手电与有限的医疗物资，抵御一波强过一波的感染潮。游戏场景、武器、特效和音效主要由程序生成，感染者网格数据随项目本地打包，无后端服务，也不依赖外部资源 CDN。

## 技术栈

| 分类 | 选型 |
| --- | --- |
| 框架 | Solid.js 1.9 |
| 语言 | TypeScript 5.7 |
| 3D 渲染 | Three.js 0.170 |
| 构建工具 | Vite 6 + vite-plugin-solid |
| UI 组件库 | ew-solid-ui 0.0.13-beta.5 |
| 状态持久化 | `ew-solid-ui/headless` 的 `useStorage` |
| 包管理 | pnpm |

## 功能特性

- **第一人称战斗**：原版 VXR-30 步枪、机械瞄具/红点瞄准、后坐力、弹道扩散、换弹动作、枪口火焰与命中反馈。
- **波次生存**：每波感染者数量、生命值和速度逐步提升；清空一波后有 9 秒补给间歇。
- **原版模型资源**：`district.bin` 包含 80 组原版建筑、街道道具、车辆、枪械、手套与感染者网格，在本地解码加载。
- **感染者系统**：包含追踪、攻击、击倒表现、绕障与爆头判定，复用原版感染者模型和动画。
- **战场补给**：街道设有固定补给点，感染者可能掉落物资；波次清空还会直接补充备弹与医疗包，并在随机位置投放补给箱。
- **生存动作**：冲刺、下蹲、跳跃、推搡解围、治疗与手电筒。
- **雨夜氛围**：原版街区布局与建筑材质、店铺招牌、道路标线、云层、雨幕、闪电、火焰、雾效与 WebAudio 程序化音效。
- **HUD 与结算**：波次、剩余敌人、罗盘、生命、治疗次数、弹药、换弹状态、命中标记、受击反馈和战后统计。
- **设置与存档**：灵敏度、渲染质量、主音量、减少闪电、静音和全屏；设置、最高分与静音状态保存在浏览器本地。
- **响应式界面**：HUD、标题页和结算页适配不同桌面窗口尺寸，但游戏操作仍需要键盘与鼠标。

## 运行要求

- Node.js 20+（已在 Node.js 20.10 与 pnpm 10 下验证）
- pnpm 10+
- 支持 WebGL2 的现代桌面浏览器
- 键盘、鼠标与指针锁定（Pointer Lock）支持

> 这是一款桌面端第一人称游戏，没有实现触屏移动与射击。手机或平板可以打开页面，但无法正常进行游戏。开始前建议使用耳机，并允许浏览器锁定鼠标。

## 快速开始

```bash
pnpm install
pnpm dev
```

开发服务器默认运行在 <http://localhost:5190>。

生产构建与本地预览：

```bash
pnpm typecheck   # TypeScript 类型检查
pnpm build       # 输出到 dist/
pnpm preview     # 默认 http://localhost:5191
```

## 操作说明

| 按键 | 操作 |
| --- | --- |
| `W` `A` `S` `D` / 方向键 | 移动 |
| 鼠标移动 | 控制视角 |
| 鼠标左键 | 射击（可长按连发） |
| 鼠标右键 | 瞄准 |
| `R` | 更换弹匣 |
| `Shift` | 向前冲刺 |
| `C` | 下蹲 |
| `空格` | 跳跃 |
| `V` | 推搡面前的感染者 |
| `Q` | 使用医疗包，持续治疗 1.34 秒后恢复最多 55 点生命 |
| `F` | 开关手电筒 |
| `H` | 隐藏/恢复 HUD |
| `Esc` | 暂停并释放鼠标 |

标题页和暂停菜单中还可以控制静音、全屏与渲染设置。失去指针锁定时，游戏会自动暂停。

## 生存规则

- 第 1 波有 12 名感染者，之后每波增加 4 名；敌人的生命值、速度与伤害也会随波次增长。
- 普通命中击杀得 100 分，爆头击杀得 150 分；清空第 N 波额外获得 `N × 150` 分。
- 初始携带 2 个医疗包，最多携带 4 个。拾取医疗包只增加 1 个治疗次数，不立即恢复生命；达到上限后无法拾取，补给会留在原地。
- 初始弹药为 30/150，备弹上限为 270；弹药包补充 45 发备弹，达到上限后无法拾取，补给会留在原地。每波清空直接补充最多 60 发备弹和 1 个医疗包；感染者也有概率掉落补给。
- 生命归零后本局结束，结算会显示抵达波次、击杀数、存活时间、得分与最高分。
- 最高分仅保存在当前浏览器中，不会跨设备同步。

## 项目结构

```text
.
├── .github/workflows/deploy-pages.yml  # GitHub Pages 自动部署
├── scripts/deploy-github.sh            # 可选的一键提交、推送与 Pages 配置脚本
├── public
│   └── models
│       └── district.bin                # gzip 压缩的原版提取模型库（约 8.6 MB 传输体积）
├── src
│   ├── App.tsx                         # 游戏阶段、HUD、弹层、设置与本地存档
│   ├── main.tsx                        # Solid 入口及组件样式按需引入
│   ├── styles.css                      # 雨夜主题、HUD、标题页与响应式样式
│   ├── game
│   │   ├── Game.ts                     # Solid 重制版主循环、波次、计分与状态同步
│   │   ├── Input.ts                    # 键鼠输入与指针锁定
│   │   ├── Player.ts                   # 移动、跳跃、下蹲、生命与手电筒
│   │   ├── Weapon.ts                   # 步枪模型、射击、换弹与推搡
│   │   ├── Zombie.ts                   # 感染者行为、命中与击倒
│   │   ├── World.ts                    # 街道、建筑、灯光、雨幕与碰撞
│   │   ├── Effects.ts                  # 枪口、弹道、血液等战斗特效
│   │   ├── Pickups.ts                  # 医疗包与弹药箱
│   │   ├── Audio.ts                    # WebAudio 程序化音效
│   │   ├── textures.ts                 # 程序化纹理
│   │   ├── zombieModel.ts              # 原版二进制模型库加载与解码
│   │   ├── zombieVaultManifest.ts      # 80 组模型数据偏移与结构清单
│   │   ├── districtLayout.ts           # 街区坐标、道具布局与碰撞
│   │   ├── modelGeometry.ts            # 提取网格到 BufferGeometry 的转换
│   │   ├── districtMaterials.ts        # 建筑、手部、天空等着色器
│   │   ├── shopSigns.ts                # 店铺、车辆与隔离区招牌
│   │   ├── groundMarkings.ts           # 道路标线、裂缝与血迹
│   │   ├── zombieAnatomy.ts            # 感染者骨骼与命中部位数据
│   │   ├── zombieMaterial.ts           # 感染者材质与 uniform 更新
│   │   └── types.ts                    # 游戏设置、HUD、回调等类型
│   └── ui
│       ├── TitleScreen.tsx             # 标题页与行动简报
│       ├── Hud.tsx                     # 战斗 HUD、罗盘与命中反馈
│       ├── PauseModal.tsx              # 暂停菜单
│       ├── SettingsPanel.tsx           # 设置面板
│       ├── GameOverScreen.tsx          # 战绩结算
│       ├── ControlsGuide.tsx           # 按键说明
│       └── Icons.tsx                   # 游戏自定义图标
├── esa.jsonc                           # ESA Pages 构建配置
├── vite.config.ts                      # Vite 与部署 base 配置
└── package.json
```

## 本地存档

| localStorage 键 | 内容 |
| --- | --- |
| `black-rain:settings` | 灵敏度、画质、音量、减少闪电 |
| `black-rain:best` | 历史最高分 |
| `black-rain:muted` | 静音状态 |

清除站点数据会同时清除这些记录。

## 部署

### GitHub Pages

仓库地址：<https://github.com/ew-solid-ui/black-rain-requiem>

`.github/workflows/deploy-pages.yml` 会在推送 `main` 分支或手动触发 Actions 时执行：

1. 安装 pnpm 10 与 Node.js 22；
2. 使用 `pnpm install --frozen-lockfile` 安装依赖；
3. 以 `VITE_BASE=/black-rain-requiem/` 构建，确保 JS、CSS 和模型资源适配 Pages 子路径；
4. 上传 `dist/` 并部署到 GitHub Pages。

首次使用时，在仓库 **Settings → Pages → Build and deployment** 中将 Source 设置为 **GitHub Actions**。部署完成后访问：

<https://ew-solid-ui.github.io/black-rain-requiem/>

也可以在本地执行可选脚本，完成提交、推送并尝试启用 Pages：

```bash
pnpm deploy:github "feat: update game"
```

脚本优先读取环境变量 `GITHUB_TOKEN`；未设置时读取 `GITHUB_CONFIG_FILE` 指定的配置，默认兼容本机 `ew-color-picker-v2/.trae/.config` 中的 `git token`。令牌仅用于本次 Git 推送和 Pages API 请求，不会写入仓库。也可以不使用该脚本，直接通过常规 Git 命令推送。

### ESA Pages

`esa.jsonc` 已提供以下配置：

- 安装命令：`pnpm install --frozen-lockfile`
- 构建命令：`pnpm build`
- 静态资源目录：`./dist`
- 未找到资源时：`singlePageApplication`

在 ESA Pages 中导入同一仓库即可。ESA 与本地预览默认使用根路径，因此无需设置 `VITE_BASE`。如果平台控制台已有同名配置，`esa.jsonc` 会覆盖对应构建配置。

## 说明

- `pnpm build` 只执行 Vite 生产构建；需要类型检查时请单独运行 `pnpm typecheck`。
- 感染者模型文件较大，首次加载需要等待；模型就绪前不会继续生成感染者。
- 画质“性能”模式会关闭实时阴影并限制像素比；设备卡顿时可在暂停菜单中切换。
- 音频由 WebAudio 实时合成，浏览器通常要求先有点击或按键手势才能播放。
- 本项目为纯前端游戏，没有账号、联网对战、后端存档或数据上报。
