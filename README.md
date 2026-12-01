<div align="center">

<img src="src/assets/sfmcl-t.png" alt="StarFall Skin Editor" width="96" height="96" />

# SFSE · StarFall Skin Editor

**为方块冒险，换个新模样。**

在浏览器里绘制 Minecraft 皮肤 · 2D / 3D 实时编辑 · 作品保存在本地

<p>
  <img src="https://img.shields.io/badge/平台-Web-0078D4?style=flat-square" alt="平台 Web" />
  <img src="https://img.shields.io/badge/界面-React%2019%20%2B%20TypeScript-61DAFB?style=flat-square" alt="React 19 + TypeScript" />
  <img src="https://img.shields.io/badge/绘制-Canvas%20%2B%20Three.js-DEA584?style=flat-square" alt="Canvas + Three.js" />
  <img src="https://img.shields.io/badge/数据-浏览器本地存储-2EA043?style=flat-square" alt="浏览器本地存储" />
</p>

[快速上手](#快速上手) · [操作与快捷键](#操作与快捷键) · [更新日志](CHANGELOG.md) · [从源码运行](#从源码运行) · [问题反馈](https://github.com/Turing158/StarFall-Skin-Editor/issues)

</div>

---

## 这是什么？

SFSE 是一个纯前端 Minecraft 皮肤编辑器。你可以在展开的 2D 纹理上逐像素绘制，也可以直接在 3D 人物模型上落笔；两种视图共享同一份皮肤，修改会实时同步，切换时保留工具、颜色和编辑历史。

点击右上角「更新日志」可在弹窗中阅读当前版本与历史改动；日志以 [Markdown 文件](CHANGELOG.md) 维护。

## 界面预览

**3D 模型编辑**

![3D 模型编辑工作台](docs/images/editor-3d.png)

<details>
<summary>查看 2D 纹理编辑</summary>

![2D 纹理编辑工作台](docs/images/editor-2d.png)

</details>

## 它能帮你做什么

| | 能力 | 说明 |
| :---: | --- | --- |
| 🎨 | **双模式绘制** | 在 2D 纹理或 3D 模型上使用铅笔、可调大小笔刷、直线、橡皮、填充和取色器，支持像素网格、缩放与视角复位。 |
| 🖌️ | **肤色、发色与明暗** | 内置各 12 种肤色和发色，提供独立肤色／发色画笔、阴影和高光工具；阴影、高光保留已有像素的透明度。 |
| 🌈 | **颜色与透明度** | 铅笔、填充、肤色、发色分别记住颜色和 0%–100% 不透明度，取色器同时采样颜色与透明度。 |
| 🧍 | **两种手臂模型** | 支持标准 4 px 与纤细 3 px 手臂，切换模型保留原始纹理。 |
| 🧩 | **图层与部位** | 编辑基础层或外层，单独显示、隐藏或隔离身体部位；创建时可选择完整双层或仅头部带外层的皮肤。 |
| ↩️ | **逐笔撤销** | 两种视图共用最近 50 次修改记录，一笔绘制或一次填充作为一个操作撤销、重做。 |
| 🗂️ | **本地皮肤库** | 从全白、Steve、Alex 预设创建作品，或导入 PNG；列表支持切换、编辑、复制、导出和删除。 |
| 💾 | **自动保存与导出** | 作品自动存入 IndexedDB，刷新后恢复；导出保留透明度的 64 × 64 PNG，网格和高亮不会进入图片。 |
| 📱 | **触屏与键盘** | 支持单指绘制、双指缩放、2D 双指平移，以及工具快捷键和 2D 键盘绘制。 |

## 快速上手

**1. 打开工作台**

按下方[从源码运行](#从源码运行)启动本地服务，或打开已部署的站点。首次进入会载入示例皮肤，之后会恢复上次保存的作品。

**2. 选一张皮肤**

展开左侧「皮肤列表」，点击「导入皮肤」选择现代 **64 × 64 PNG**；也可点击列表右上角的加号，从全白、Steve、Alex 预设开始。名称留空时使用预设名称。

创建时可选择「双层皮肤」或「单层皮肤」：双层允许所有身体部位编辑外层，单层只保留头部外层；两者都使用 64 × 64 纹理。

**3. 开始绘制**

选择 2D / 3D 视图、绘图工具与颜色，再选择基础层或外层。左键或单指即可绘制；编辑被遮挡的位置时，可以隐藏外层或隔离身体部位。填充只作用于当前部位、图层的单个面。

**4. 保存与整理**

等待底部显示「已保存到本地」，即可在下次打开时继续。点击画布右上角「导出」下载 PNG，用于备份或交给游戏、启动器设置为角色皮肤。右键皮肤库中的条目可编辑、复制、导出或删除对应作品；复制后选中新副本，名称自动添加 `-1`、`-2` 等不重名的数字后缀。

## 操作与快捷键

| 操作 | 2D 纹理 | 3D 模型 |
| --- | --- | --- |
| 左键 / 单指 | 绘制；平移工具下拖动画布 | 绘制；旋转工具下环绕模型 |
| 右键拖动 | 平移纹理 | 旋转模型 |
| 滚轮 / 中键拖动 | 缩放纹理 | 缩放模型 |
| 双指手势 | 平移并缩放 | 缩放 |
| 重置视角 | 点击缩放百分比或复位按钮，居中并适应画布 | 点击「适应画布」或复位按钮，恢复模型视角 |

| 快捷键 | 功能 |
| --- | --- |
| `B` / `Shift + B` / `L` | 铅笔 / 笔刷 / 直线 |
| `E` / `G` / `I` | 橡皮 / 填充 / 取色 |
| `S` / `D` | 阴影 / 高光 |
| `Esc` | 取消尚未落笔的直线 |
| `1` / `2` | 切换到 2D / 3D |
| `H` | 切换绘制与平移 / 旋转 |
| `Ctrl / ⌘ + Z` | 撤销 |
| `Ctrl / ⌘ + Shift + Z` | 重做 |
| `Ctrl / ⌘ + S` | 导出 PNG |
| `?` | 打开快捷键表 |
| 方向键 | 2D 画布聚焦后移动像素光标；平移模式下移动视图 |
| `Space` / `Enter` | 2D 画布聚焦后应用当前绘图工具 |
| `Shift + F10` | 聚焦皮肤条目后打开菜单 |

<details>
<summary>颜色、图层与皮肤库的更多操作</summary>

- **笔刷 / 直线**：点击铅笔工具，在面板中切换铅笔、笔刷或直线。铅笔固定 1 px；笔刷和直线共用右侧的 1–16 px 大小设置，默认 3 px，并共用铅笔颜色与透明度。方形笔刷在当前面内裁剪，偶数大小向右、下多覆盖一格。直线按下确定起点，拖动预览、松开落笔；移出起点所在面后松开或按 Esc 会取消。2D 画布聚焦后，也可按空格 / Enter 确定起点，方向键移动，再按空格 / Enter 确定终点。预览不进入自动保存或 PNG，每条直线只需撤销一次。
- **颜色**：工具图标内显示各自的颜色，右侧面板标明当前编辑的工具。拖动不透明度滑条即时调整，或输入百分比后按回车、移开焦点确认。修改 HEX、色相或肤色／发色预设会保留透明度；取色器更新最近使用的彩色工具。绘制直接替换像素 RGBA，重复经过不会累积不透明度。
- **悬停预览**：铅笔、笔刷、橡皮、阴影和高光在 2D／3D 中显示鼠标所在像素的落笔效果，包含颜色与透明度、笔刷覆盖范围、擦除后的透明效果及明暗强度。移出可编辑区域即恢复；悬停不会修改作品、生成撤销记录，也不会进入自动保存或 PNG 导出。
- **橡皮**：选中后右侧显示橡皮大小，支持 1–16 px，默认 1 px，在当前会话独立记住大小。悬停预览与实际擦除使用相同方形范围，限制在当前面内，一次拖动作为一次撤销操作。
- **肤色 / 发色**：点击工具打开对应的 12 色预设面板，选择后启用独立画笔，也可在右侧自定义颜色。发色包含金、棕、红、灰、黑等常用色；两个画笔在当前会话分别保留颜色与不透明度，支持 2D／3D 绘制。
- **阴影 / 高光**：各自记住 1%–99% 的强度，默认 20%。它们将已有像素与黑色或白色混合，跳过全透明区域，同一笔经过同一像素只应用一次；松开后再次绘制可叠加效果。
- **图层 / 部位**：眼睛按钮控制显示，点击身体部位名称可隔离对应部位。隐藏的部位不参与绘制；跨越 UV 接缝时不会连接无关纹理区域。
- **视图**：2D 的平移、缩放在切换模式后保留。3D 可从视角菜单选择固定方向，模型像素网格可以单独开关。
- **皮肤列表**：点击左侧底部三横线按钮展开列表，再次点击恢复工具和设置面板；手机上列表显示在画布上方。同名导入会作为不同作品保留，切换前保存当前修改，切换后清空撤销 / 重做历史。
- **删除**：删除操作需要确认。删除当前作品后会切换到剩余作品，删除最后一张会自动创建空白皮肤。

</details>

## 数据与兼容性

- 皮肤像素、作品名称和模型信息保存在当前站点的浏览器 **IndexedDB** 中，编辑时合并自动保存。清除站点数据、更换浏览器或设备不会保留这些作品，请通过 PNG 导出备份。
- 当前支持现代 **64 × 64 PNG**。旧版 64 × 32、高清皮肤、云同步和账号皮肤上传尚未实现。
- 标准与纤细模型需要手动选择；切换模型不会自动重绘或转换原始纹理。
- 3D 编辑需要 **WebGL 2**；浏览器不支持时仍可使用 2D 模式。字体、预设和界面素材随站点提供，运行时无需第三方字体服务。
- 浏览器自动化验证使用 Chromium，触屏测试使用输入模拟；实体手机、Safari 和 Firefox 的完整兼容性仍待验证。

## 给开发者

### 从源码运行

需要 **Node.js 22.12+**，也兼容 Node.js 20.19+。

在仓库根目录执行：

```bash
npm install
npm run dev
```

打开终端显示的地址，默认是 `http://localhost:5173`。已提交 `package-lock.json`，复现依赖或在 CI 中构建时可使用 `npm ci`。

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动 Vite 开发服务器 |
| `npm run build` | TypeScript 检查并生成 `dist/` 静态资源 |
| `npm run preview` | 本地预览生产构建 |
| `npm run lint` | ESLint 与 React Hooks 检查 |
| `npm test` | Vitest 单元测试 |
| `npm run test:e2e` | Playwright 浏览器交互测试 |
| `npm run check:changelog` | 检查项目版本、锁文件与最新发布日志是否一致 |

### 项目结构

```text
src/
├── App.tsx       工作台与工具状态
├── components/  取色器、皮肤列表、菜单与对话框
├── editor/      像素操作、纹理映射、历史记录与 2D Canvas
├── preview/     Three.js 模型、射线拾取与 3D 编辑
├── storage/     IndexedDB、作品管理与 PNG 导入
├── assets/      预设皮肤、品牌图标与背景
├── theme.css    主题颜色与字体变量
└── styles.css   响应式布局与交互样式
public/fonts/   本地 UI 字体及许可证
tests/          Playwright 浏览器测试
scripts/        字体子集维护与更新日志检查
docs/images/    README 界面截图
design-system/  设计规范
plan/init.md    功能范围、架构与验收记录
CHANGELOG.md    Markdown 版本更新日志
```

实际技术栈为 **React 19 + TypeScript + Vite + Canvas + Three.js**，图标使用 Lucide。像素算法独立于 React；`SkinDocument` 统一维护 RGBA 数据和原尺寸纹理 Canvas，2D 与 3D 共用编辑接口。网格、选择和光标单独绘制，每个完整笔画或填充只生成一次历史记录。

主题变量在 `src/theme.css` 中管理，像素圆角由 `src/components/pixelFrames.ts` 生成。更改中文界面文案或更新日志后，可运行 `python3 scripts/update-fonts.py` 更新 Noto Sans SC 子集；该维护脚本需要联网，应用使用本地字体。

### 版本与更新日志

`package.json` 是版本号的唯一来源，页面标识和更新日志弹窗均读取它。根目录 `CHANGELOG.md` 是日志正文的唯一来源，使用 Markdown 标题、列表、粗体、链接与代码等语法，随构建打包，无需额外请求。

每次更新版本号时，必须在同一次修改中更新日志：

1. 平时将尚未发布的改动记在顶部 `## 未发布` 下，按新增、改进、修复、维护等类别整理。
2. 升版前查看上一次版本标签或升版提交至当前的 Git 历史和差异，并包含本次准备发布的暂存区、工作区修改。日志记录的范围是**上一版本到本次修改版本号之前**的所有实际变更，合并重复项，保留用户可理解的行为说明。
3. 将这些条目整理到 `## X.Y.Z - YYYY-MM-DD` 下，新版本在前、旧版本保留，顶部重新留出「未发布」区域。首次建立日志使用可核实的首版内容，不补造不存在的版本。
4. 使用 `npm version <新版本号> --no-git-tag-version` 同步更新 `package.json` 与锁文件；准备新日志在前，执行升版在后。该命令会自动检查日志，`npm run build` 也会在构建前检查版本是否一致、当前版本是否有实际条目。
5. 更新字体子集，执行检查、测试和构建，将版本、日志和相关修改一起提交。

首版记录以原页面显示的 `1.0.0` 为准，项目元数据中遗留的 `0.1.0` 已修正。后续改动先记入「未发布」，升版时再整理到对应版本下。

### 验证

```bash
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

浏览器测试覆盖双模式编辑、UV 拾取、透明外层、PNG 像素一致性、皮肤库、刷新恢复、响应式布局和触屏手势。单元测试覆盖像素工具、填充边界、透明度、历史记录、视图坐标和模型 UV 映射。

如使用已有 Chromium，可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定可执行文件。测试配置已启用 SwiftShader 软件渲染；部分 Linux 环境仍需要显示服务，可运行 `xvfb-run -a npm run test:e2e`。Linux 缺少浏览器系统依赖时，可用 `npx playwright install --with-deps chromium` 安装。

### 静态部署

```bash
npm run build
npm run preview
```

将 `dist/` 上传到静态托管平台即可，不需要 API 服务、密钥或数据库服务器。部署平台的构建命令为 `npm run build`，输出目录为 `dist`。

默认资源路径面向域名根目录。部署到 GitHub Pages 等子路径时，请按实际路径构建，例如：

```bash
npm run build -- --base=/StarFall-Skin-Editor/
```

## 后续计划

旧版 64 × 32 格式兼容、对称绘制、跨面连续笔刷与填充、动画预览及 2D / 3D 并排编辑。详细设计和已有验收记录见 [项目计划](plan/init.md)。

## 致谢与资源来源

- 界面延续 [SFMCL-T](https://github.com/Turing158/SFMCL-Transformed) 的 StarFall 像素风格，布局与主题参考 UI UX Pro Max 和 Theme Factory。
- Steve / Alex 预设纹理来自 [Mojang Bedrock Samples](https://github.com/Mojang/bedrock-samples/tree/15701fa9c13923f12662984c32c124327e40e3d3/resource_pack/textures/entity)。
- 本地字体保留各自许可：[Fusion Pixel](public/fonts/OFL-FusionPixel.txt)、[Noto Sans SC](public/fonts/OFL-NotoSansSC.txt)、[DejaVu Sans](public/fonts/LICENSE-DejaVu.txt)。GitHub 标识使用 Octicons，许可见 [MIT 声明](src/assets/LICENSE-Octicons.txt)。

SFSE 是独立创作工具，与 Mojang 或 Microsoft 无关联。
