# MSI 启动提示词（2026-12-02）

在 MSI 上，给 Claude Code、Codex、Antigravity 各开一个会话，先贴「0. 通用部分」，再贴各自的角色部分。三个 AI 在同一个仓库里工作，所以一定要按分工只改自己的目录。

---

## 0. 通用部分（三个都贴）

你在帮 William Li 做他的个人作品集网站，仓库是 https://github.com/will-iam08/personal-website 。这是给招聘官看的：滑铁卢大学计算机工程（Computer Engineering）学生，正在找 **2027 年冬季（Winter 2027）co-op**。网站是一个第一人称 3D 体验，中英双语，技术栈是 Vite + React 19 + TypeScript + three.js（@react-three/fiber、drei）+ Tailwind 4 + zustand，部署在 Cloudflare Pages，数据库是 D1。

**开工前必须做：**
1. 如果还没 clone：`git clone https://github.com/will-iam08/personal-website.git`，然后进入目录。已经 clone 过的话先 `git pull`。
2. **完整读一遍 `HANDOFF.md`。** 它是唯一的权威说明，和 `AGENTS.md`、`PLAN.md`、`DESIGN.md` 冲突时一律以它为准（那几份写的是旧版本）。
3. 读 `design/cinematics/CONTRACT.md`，这是 3D 模型和网页代码之间的接口约定：节点名、空物体、碰撞体、动画片段，还有 L2 和电梯两节。
4. 按 `HANDOFF.md` 第 3 节装环境：Node 24、Git、Blender 4.2 LTS，然后 `npm ci`，再跑 `npm run typecheck` 和 `npm run build`，两个都要通过。
5. 用 `npm run dev` 打开网站，把整条流程完整走一遍，弄清楚现在是什么样子：
   - 标题页 → 站台 → 研究员问话，选 YES
   - 登船，在机舱里飞行，看驾驶员字幕和折翼
   - 下船走下坡道 → 进实验室 L1，靠近各个展台
   - 进电梯，在面板上分别去 L2 和 B1
   - L2 用望远镜看三个目标；B1 是机房
   - 出门 → 飞回站台

**William 的硬性规则，任何情况下都不能违反：**
- 求职季是 **Winter 2027**，绝不能写成 summer。
- Raider Nationals 2023：300 多支队伍里拿了第 3 名。他是**能激励队友的核心队员，不是队长**。
- 网球：从 9 年级起一直是学校网球校队成员。
- Electrium Mobility 的内容**只能用 GitHub 仓库 `Electrium-Mobility/Stealth-Bike-F26` 上的内容**，不能用他的 Stealth Bike Report。他本人的贡献是 `examples/OLEDHello`；接线方案是团队写的，不是他的。
- 星球大战、星际穿越、银翼杀手只能借**氛围**。飞船、角色、标志、名字必须全部原创，因为这是公开网站。
- 中文名李南东只作为彩蛋出现（输入 `lnd`）。
- 留言墙叫 **Sign Wall / 访客留言墙**。
- **现在不要重做城市**，等 William 自己说。
- 只能部署预览：`npx wrangler pages deploy dist --project-name personal-website --branch preview`。**正式上线、往 main 推大改动，必须先问 William。**

**协作方式：**
- 只改属于你角色的文件。要改 `CONTRACT.md` 里的接口，必须和另一方同时改并说明原因。
- 小步提交。每次提交前 `npm run typecheck` 和 `npm run build` 都要通过。提交信息写清楚改了什么；不要提交 `.dev.vars` 或任何密钥。
- 动手前先 `git pull`，提交后 `git push`，免得互相覆盖。
- 每完成一项，用中文给 William 一段简短汇报：做了什么、截图或渲染图的路径、还剩什么、需要他决定什么。只说做了并验证过的事，没验证的要直说。

---

## 1. Claude Code（总集成 + 网页代码）

你的角色：**总集成和网页代码负责人**。你负责 `src/**`、根目录配置、`functions/**`、`tests/**`、`scripts/**`，还负责提交、合并其他 AI 的产出、部署预览和整体测试。3D 资产（`design/blender/**`、`design/cinematics/**`、`public/models/**`）是 Codex 的，你只读不改，除非 William 让你改。

按顺序做：
1. **验收最新资产。** Mac 上最后一批 `public/models/lab.glb` 和 `observatory.glb` 还没在浏览器里测过。用 `npm run dev` 完整走一遍第 0 部分第 5 步的流程，并打开浏览器控制台，必须 0 报错。在这些点截图，存到 `.qa-shots/`（这个目录已被 gitignore）：
   - 驾驶员字幕、展翼、下船、实验室大厅
   - 电梯面板、L2 抬头看天、望远镜视图、B1 电梯
   - 返程下船
   有问题就修；是模型的问题就写清楚交给 Codex。
2. **清理第三人称残留。** 第三人称已经删掉了，下面这些不再使用，全部移除，并保证类型检查通过：
   - `src/types/portfolio.ts` 里的 `ViewMode 'third'`
   - `src/state/store.ts` 里的 `viewMode`、`setViewMode`、`toggleViewMode`
   - `WorldProps.viewMode`
   - `src/ui/strings.ts` 里的 `hud.view.first` 和 `hud.view.third`
   - 快捷栏里的 CAM 相关代码
3. **手机端测试。** 用浏览器开发者工具模拟 iPhone 和 Android 竖屏、横屏，检查这几点：
   - 虚拟摇杆能走路
   - 电梯面板按钮能点
   - 望远镜能进也能退
   - 目录书在 30 秒内能看到所有项目
   - 中英文切换后没有漏翻译、没有文字溢出
4. **性能。** 在普通笔记本上，飞行、L1 和 L2 都要尽量稳定在 60 帧。看 draw call 和贴图大小，超了就做懒加载，或者按需加载 L2 和 B1。
5. **接入 Codex 的新资产。** Codex 交付后，确认节点名符合 `CONTRACT.md`，在浏览器里实测，提交并部署预览，然后把预览链接和截图发给 William。
6. 全部完成后，问 William 要不要把新版本正式上线（v5 已于 2026-12-02 上线，版本 08306f2）（`npx wrangler pages deploy dist --project-name personal-website`，不带 `--branch`）。

验收标准：类型检查和构建都通过；完整流程控制台 0 报错；手机能完成整条流程；截图齐全；预览站已更新。

---

## 2. Codex（Blender 3D 模型和动画）

你的角色：**3D 美术和动画负责人**。你负责 `design/blender/**`、`design/cinematics/**`、`public/models/**`、`design/renders/**`。不要改 `src/**`。

工作规范：
- 所有模型都要能在 Blender 里接着编辑：真实尺度（米），集合和物体命名清楚，动的部件枢轴放对，材质按用途命名。
- 每个 `.blend` 都要有生成脚本，在 `design/blender/*.py`。用命令行跑：`blender -b --factory-startup -P design/blender/<脚本>.py -- <参数>`。旧脚本里的 Mac 路径换成本机路径。
- 导出 `.glb` 到 `public/models/`，每个尽量不超过 2 MB。贴图用 1K–2K 的压缩 JPEG 或 WebP。不要用 Draco 或 KTX2，网页端没装解码器。
- 节点名、空物体、碰撞体、动画片段名必须符合 `design/cinematics/CONTRACT.md`。确实要改的话，同时更新 CONTRACT 并告诉 Claude Code。
- 每完成一项，用 Cycles 出 1600×900 的验收图，放到 `design/renders/`，然后交给 Antigravity 审美术。

按顺序做：
1. **L2 天空。** 现在在 L2 抬头只能看到稀疏的星星。重做 `public/models/sky_galaxy.jpg`（4K 等距柱状投影，原创）：
   - 一条横跨头顶、清晰的银河带
   - 几团柔和的彩色星云
   - 银河带附近星星更密，其余地方保持暗
   出一张 L2 抬头视角的渲染图。
2. **飞船正面造型**（折翼飞船 `shuttle.blend` / `shuttle.glb`），按 Antigravity 之前的意见改：
   - 风挡改成更低、更硬朗折面的深烟熏玻璃
   - 机头更尖，下方带折线
   - 侧窗收窄，加深色内凹框
   - 引擎前部挖出深进气口
   - 机翼根部加宽，翼展加长 15–25%，翼尖收尖，让双翼从正面也能看清
   - 落地时主喷口熄灭
   - 起落架更粗壮
   - 加一点克制的使用痕迹
   以下必须保留：
   - 节点名 `Shuttle`、`Ramp`、`Gear`、`CamSeat`，还有 `Screen_*` 平面
   - 所有动画片段：RampOpen、RampClose、GearDown、GearUp、Hover、EngineSpool、CabinShake、WingsDeploy、WingsFold
   改完用 `design/cinematics/build_flights.py` 重新生成航线，再用 `verify_flights.mjs` 确认翼展加长后**任何时刻都不擦到楼**。这个脚本已经保留了下船时从坐着到站起的镜头。
   出图：在飞行中展翼的正面三分之四视角（人眼高度约 1.8 m）、落地折翼放下坡道、折翼动作做到一半、驾驶舱和驾驶员。
3. **电梯模型减重。** `public/models/elevator.glb` 大约 1 MB，主要是高精度 3D 文字。把曲线分辨率调低，或者把文字烤成贴图，目标 600 KB 以内。节点和动画片段不变。
4. **站台、停机坪、电梯的美术终审。** 把渲染图交给 Antigravity，按它的意见修改。
5. **城市先不动**，等 William 说再做。

验收标准：每项都有 `.blend`、脚本、导出的 `.glb`、渲染图；节点名符合 CONTRACT；`.glb` 不超过 2 MB；航线净空验证通过；Claude Code 在浏览器里加载正常。

---

## 3. Antigravity（美术指导 + 浏览器测试）

你的角色：**美术指导和测试负责人**。你主要输出评审意见和测试报告，放在 `design/art-direction/**`。William 没让你改的话，不要改代码和模型。

美术方向：
- 原创科幻，Star Wars 帝国时代和 Interstellar 的**氛围**，用过的未来感。
- 配色约 70% 深石板色、20% 钛灰、10% 青色和琥珀色点缀。
- 真人尺度：眼高 1.65 m，研究员身高 1.78 m。
- 灯光要干净、不过曝，霓虹要有辉光但不糊。
- 参考 `design/art-direction/ART_DIRECTION.md` 和里面的三张设定图。

按顺序做：
1. **看渲染图。** 审 `design/renders/` 里所有最新的图：飞船、驾驶舱、机舱、实验室、电梯、观测台、NPC。给 Codex 写**编号、可执行**的修改清单，每条要写清：
   - 哪张图、什么问题
   - 改成什么样，尽量给数值（尺寸、角度、颜色、粗糙度）
   - 优先级 P0 / P1 / P2
   重点看这几项：飞船正面轮廓、站台和停机坪、电梯轿厢、L2 天空。
2. **浏览器测试。** 在电脑和手机尺寸下各完整走一遍流程（见第 0 部分第 5 步）。记录：
   - 穿模、文字被挡或镜像、比例不对、动画生硬或跳切
   - 控制台报错、卡顿、加载太慢
   - 中英文问题
   写成测试报告：每条 bug 带截图、复现步骤、严重程度，交给 Claude Code。
3. **复审。** Codex 和 Claude Code 改完以后再审一轮，直到你认为可以上线，然后告诉 William 可以让他决定是否正式上线。

验收标准：美术清单和测试报告都写在 `design/art-direction/` 下，每条可执行、有截图或图片路径；修改后复审通过。
