/**
 * Portfolio chapters 01–05 (data-driven).
 * OWNED BY NEON.
 *
 * To add a future project:
 *   1. Drop optimized media into `public/projects/<slug>/`.
 *   2. Insert a new `Project` object before chapter `'05'` (or bump `'05'` to `'06'`).
 *   3. The Lectern Book tabs and Basement Redstone Bays automatically pick it up.
 */
import type { Project } from '@/types/portfolio'

export const projects: Project[] = [
  /* ───────────────────────── Chapter 01: Motion Track ───────────────────────── */
  {
    id: 'motion-track',
    chapter: '01',
    tabColor: '#0f766e',
    shortTitle: {
      en: 'Motion Track',
      zh: '康复穿戴系统',
    },
    title: {
      en: 'Motion Track — Clinical Rehab Wearable & Portal',
      zh: 'Motion Track — 临床康复穿戴与全栈追踪系统',
    },
    tagline: {
      en: 'ESP32 forearm IMU wearable, SwiftUI BLE/PPG iPhone companion, and React 19 clinical dashboard built for UWaterloo ECE 198 & CCCARE.',
      zh: '面向滑铁卢大学 ECE 198 与 CCCARE 的端到端康复系统：ESP32 前臂穿戴 + SwiftUI 蓝牙/摄像头心率 iOS 端 + React 19 临床看板。',
    },
    summary: {
      en: 'Built to help clinicians supervise 10–30 older-adult exercise participants in clinic and at home. An ESP32 + MPU6050 forearm wearable runs an on-device rep-counting state machine with an SSD1306 OLED readout, streams live progress over BLE to a SwiftUI iPhone app with fingertip camera PPG pulse estimation and offline retry sync, and feeds a 3-role React 19 / Express 5 / SQLite & Turso clinical review platform.',
      zh: '为解决 CCCARE 康复教练同时监管 10–30 名老年学员动作达标率与居家随访难题而打造。前臂穿戴端由 ESP32 + MPU6050 在板级实时运行动作状态机与 OLED 计数显示；SwiftUI iOS 端通过 BLE 同步计数、利用手机摄像头 PPG 估算运动前后心率并支持离线幂等补传；临床端基于 React 19 + Express 5 + SQLite/Turso 提供患者、医生与管理员三视角闭环管理。',
    },
    role: {
      en: 'Embedded, Mobile & Full-Stack Engineer (UWaterloo ECE 198 · Group 65)',
      zh: '嵌入式、移动端与全栈工程师（UWaterloo ECE 198 · 第 65 组）',
    },
    period: {
      en: 'Fall 2026',
      zh: '2026 年秋季',
    },
    stack: ['ESP32', 'MPU6050 IMU', 'SSD1306 OLED', 'BLE GATT', 'SwiftUI', 'Camera PPG', 'React 19', 'Express 5', 'SQLite / Turso', 'C++17'],
    highlights: [
      {
        en: 'Engineered on-device C++ tilt & wrist rep counters for biceps curls, shoulder presses, and back rows: 10,000/10,000 accuracy in standard curl simulation, 3,998/4,000 under noise stress, and 0 false positives across 1,400 partial-lift/tremor rejection trials.',
        zh: '在 ESP32 端实现弯举、推举与划船三类动作 C++ 状态机：标准弯举仿真 10,000/10,000 零误差、高噪声压测 3,998/4,000，1,400 组半程/抖动误触测试零误报。',
      },
      {
        en: 'Built SwiftUI companion app featuring BLE GATT live rep mirroring, dual-lens fingertip camera PPG heart-rate checkpoints (before & after sets), and an idempotent offline sync queue (`client_id`) that prevents duplicate uploads.',
        zh: '开发 SwiftUI iPhone 伴侣应用，集成 BLE GATT 实时计数镜像、前后置镜头指尖 PPG 脉搏测算，以及基于 `client_id` 的离线幂等同步队列，断网不丢数据且重试不重复记账。',
      },
      {
        en: 'Shipped Patient (`/`), Doctor (`/doctor`), and Admin (`/admin`) web portals plus an interactive no-hardware wrist simulator backed by 179+ passing automated tests (68 backend, 84 frontend, 27 C++ host tests, and Swift packet/PPG suites).',
        zh: '交付患者/医生/管理员三端临床 Web 门户及免硬件交互式传感器仿真器，覆盖 179+ 自动化测试（68 后端、84 前端、27 固件宿主机仿真及 Swift 蓝牙/心率校验）。',
      },
      {
        en: 'Designed a 3D-printed "Diamond Ends" Fusion CAD forearm enclosure keeping the IMU aligned along the radius while keeping the I²C OLED glanceable mid-set.',
        zh: '参与设计 3D 打印 "Diamond Ends" Fusion CAD 前臂外壳，在保证 IMU 轴向稳定的同时让 OLED 计数屏幕在训练中一目了然。',
      },
    ],
    metrics: [
      { value: '10k / 10k', label: { en: 'Simulated Curl Reps', zh: '弯举仿真准确率' } },
      { value: '0 / 1,400', label: { en: 'False Positive Rejections', zh: '1400 次误触零误报' } },
      { value: '179+', label: { en: 'Automated Tests Passing', zh: '跨端自动化测试' } },
      { value: '3 Portals', label: { en: 'Patient · Doctor · Admin', zh: '患者·医生·管理三端' } },
    ],
    links: [
      {
        kind: 'github',
        label: { en: 'GitHub Repository', zh: '查看 GitHub 仓库' },
        href: 'https://github.com/will-iam08/motiontrack-esp32',
      },
    ],
    media: [
      {
        kind: 'image',
        src: '/projects/motion-track/wearable-hero.jpg',
        alt: {
          en: 'Motion Track 3D-printed Diamond Ends forearm wearable CAD render with OLED rep display',
          zh: 'Motion Track 3D 打印前臂穿戴外壳 CAD 渲染图与 OLED 实时计数显示',
        },
        caption: {
          en: 'Forearm wearable enclosure CAD ("Diamond Ends") with live SSD1306 OLED rep counter',
          zh: '"Diamond Ends" 前臂穿戴外壳 CAD 设计与 SSD1306 OLED 实时计数显示',
        },
        width: 1200,
        height: 600,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/hardware-architecture.png',
        alt: {
          en: 'Hardware wiring schematic connecting MPU6050, ESP32 DevKit V1, SSD1306 OLED, power rail, and iPhone BLE',
          zh: '硬件电路与接线架构图：MPU6050、ESP32、SSD1306 OLED、稳压供电与 iPhone BLE',
        },
        caption: {
          en: 'Dual-I²C hardware architecture: ESP32 + MPU6050 (GPIO 32/33) + SSD1306 OLED (GPIO 21/22) + BLE',
          zh: '双 I²C 硬件架构：ESP32 + MPU6050（GPIO 32/33）+ SSD1306 OLED（GPIO 21/22）+ BLE',
        },
        width: 1400,
        height: 788,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/software-architecture.png',
        alt: {
          en: 'End-to-end software data flow from ESP32 BLE to SwiftUI iOS sync, Express 5 API, SQLite/Turso, and React 19 portals',
          zh: '全链路软件数据流图：ESP32 BLE → SwiftUI 离线同步 → Express 5 API → SQLite/Turso → React 19 门户',
        },
        caption: {
          en: 'End-to-end telemetry pipeline with idempotent offline HTTPS upload & dual SQLite/Turso storage',
          zh: '端到端数据链路：离线幂等 HTTPS 补传与 SQLite / Turso 双模式持久化',
        },
        width: 1400,
        height: 788,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/mobile-pulse.jpg',
        alt: {
          en: 'SwiftUI iPhone companion app measuring fingertip camera PPG pulse before a workout',
          zh: 'SwiftUI iPhone 端运动前指尖摄像头 PPG 心率测量界面',
        },
        caption: {
          en: 'iOS companion camera PPG pulse check before & after each exercise set',
          zh: 'iOS 伴侣端摄像头 PPG 脉搏测算（运动前后心率检查点）',
        },
        width: 1000,
        height: 563,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/patient-live.png',
        alt: {
          en: 'Patient web dashboard showing live arm curl rep count and heart-rate checkpoints',
          zh: '患者端实时训练看板：弯举计数进度与心率检查点',
        },
        caption: {
          en: 'Patient live workout HUD with target reps and BPM status',
          zh: '患者端实时训练 HUD 与心率达标追踪',
        },
        width: 1280,
        height: 1180,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/doctor-console.png',
        alt: {
          en: 'Doctor console displaying assigned patient triage inbox and exercise compliance',
          zh: '医生端临床工作台：患者随访收件箱与训练完成度',
        },
        caption: {
          en: 'Doctor console for cohort triage, care-plan rep targets, and messaging',
          zh: '医生端随访分诊台、康复处方调整与医患消息面板',
        },
        width: 1280,
        height: 1180,
      },
      {
        kind: 'video',
        src: '/projects/motion-track/motion-track-demo.mp4',
        poster: '/projects/motion-track/interactive-showcase.png',
        alt: {
          en: '31-second Motion Track system walkthrough demo video',
          zh: 'Motion Track 31 秒全流程系统演示视频',
        },
        caption: {
          en: '31-second end-to-end walkthrough: wearable simulator, live workout, and clinical portals',
          zh: '31 秒端到端演示：腕部传感器仿真、实时训练与医生/管理员工作台',
        },
      },
    ],
    coverIndex: 0,
    status: 'shipped',
  },

  /* ───────────────────────── Chapter 02: My Internship Notebook ───────────────────────── */
  {
    id: 'internship-notebook',
    chapter: '02',
    tabColor: '#b33812',
    shortTitle: {
      en: 'Intern Notes',
      zh: '实习手账',
    },
    title: {
      en: 'My Internship Notebook — Offline-First PWA & Clipper',
      zh: 'My Internship Notebook — 零依赖离线实习手账与剪藏插件',
    },
    tagline: {
      en: 'Live zero-dependency offline-first PWA (internshipnotebook.app) + Chrome/Edge/Firefox MV3 job clipper + timed WPM/STAR mock interview coach.',
      zh: '已上线的零运行时依赖离线优先 PWA（internshipnotebook.app），配套三大浏览器 MV3 职位剪藏插件与 WPM/STAR 模拟面试教练。',
    },
    summary: {
      en: 'A tactile paper-notebook web app designed for Waterloo Co-op and SWE recruiting without mandatory accounts or spreadsheet chaos. Ships zero npm runtime packages to the browser, runs seamlessly offline via Service Worker and a resilient autosave queue, pairs with a cross-browser MV3 Save Jobs extension and a zero-dependency Java 21 local REST server, and includes a 62-question bank with a timed mock interview coach.',
      zh: '专为滑铁卢 Co-op 与软件工程求职打造的纸质手账风应用，无需强制注册即可私密管理全周期投递。浏览器端实现零第三方运行时依赖，依托 Service Worker 与断点重试保存队列保障离线流畅可用；配套 Chrome/Edge/Firefox 跨浏览器 MV3 职位剪藏插件与零依赖 Java 21 本地 REST 服务，并内置 62 题岗位题库与计时模拟面试教练。',
    },
    role: {
      en: 'Creator & Sole Full-Stack Engineer',
      zh: '独立作者与全栈工程师',
    },
    period: {
      en: '2026 · Live in Production',
      zh: '2026 年 · 已上线运行',
    },
    stack: ['Vanilla ES Modules', 'PWA / Service Worker', 'Chrome / Edge / Firefox MV3', 'Java 21', 'Playwright', 'GitHub Actions', 'Supabase RLS'],
    highlights: [
      {
        en: 'Architected a single pure-JS domain & validation core shared across the static offline PWA, MV3 job clipper, and local Java 21 HTTP server (`jdk.httpserver` + atomic TSV persistence) with 0 runtime npm dependencies shipped to users.',
        zh: '设计纯 ES Module 领域校验核心，统一驱动静态离线 PWA、跨浏览器 MV3 剪藏插件与 Java 21 本地 REST 服务（原子 TSV 存储），前端零第三方运行时包体积。',
      },
      {
        en: 'Built a cross-browser Save Jobs MV3 extension (`Alt+Shift+S`) that extracts `schema.org/JobPosting` metadata from Greenhouse, Lever, Ashby, Workday, and LinkedIn and hands it off hash-locally without touching external servers.',
        zh: '开发支持 Chrome/Edge/Firefox 的一键剪藏插件（`Alt+Shift+S`），自动解析 Greenhouse、Lever、Ashby、Workday、LinkedIn 职位结构化信息并通过本地 Hash 路由安全导入。',
      },
      {
        en: 'Engineered a Timed Mock Interview Coach with 62 role-matched questions, live speaking-pace telemetry (100–180 WPM target band), filler-word detection, STAR structure checks, and `.ics` calendar deadline exports.',
        zh: '内置 62 题分岗位面试题库与计时模拟面试教练，实时监测语速区间（100–180 WPM）、口癖词与 STAR 结构完整度，并支持导出带双提醒的 `.ics` 截止日历。',
      },
      {
        en: 'Automated CI quality gate running 29 Node unit suites, 20 Playwright E2E specs across Desktop Chromium and iPhone 13 WebKit, Java security tests, and a daily GitHub Actions feed of US/Canada tech openings.',
        zh: '搭建自动化 CI 门禁：每次提交均运行 29 组 Node 单元测试、20 组桌面端 Chromium + iPhone 13 WebKit Playwright 端到端测试、Java 安全测试及每日北美实习岗位抓取流水线。',
      },
    ],
    metrics: [
      { value: '0 Deps', label: { en: 'Browser Runtime Packages', zh: '前端运行时零依赖' } },
      { value: '49 Suites', label: { en: '29 Unit + 20 E2E Specs', zh: '29 单元 + 20 E2E 测试' } },
      { value: '3 Browsers', label: { en: 'Chrome · Edge · Firefox MV3', zh: '三大浏览器 MV3 插件' } },
      { value: '62 Qs', label: { en: 'Role-Matched Bank + Coach', zh: '岗位题库与模拟教练' } },
    ],
    links: [
      {
        kind: 'live',
        label: { en: 'Launch Live App', zh: '打开线上应用' },
        href: 'https://internshipnotebook.app/',
      },
      {
        kind: 'demo',
        label: { en: 'Interactive Demo', zh: '免登录互动演示' },
        href: 'https://internshipnotebook.app/#/welcome',
      },
      {
        kind: 'github',
        label: { en: 'GitHub Repository', zh: '查看 GitHub 仓库' },
        href: 'https://github.com/will-iam08/internship-notebook',
      },
    ],
    media: [
      {
        kind: 'image',
        src: '/projects/internship-notebook/hero-banner.jpg',
        alt: {
          en: 'My Internship Notebook editorial showcase featuring tabbed spiral notebook, Kanban board, job clipper, and mock interview gauge',
          zh: 'My Internship Notebook 主视觉：手账式界面、五列看板、一键剪藏与模拟面试仪表盘',
        },
        caption: {
          en: 'Tactile paper-notebook workspace with 5-stage CVD-safe Kanban, Workspace Builder & analytics',
          zh: '纸质手账风工作区：色觉友好五列看板、三步工作区定制与投递洞察',
        },
        width: 1200,
        height: 600,
      },
      {
        kind: 'gif',
        src: '/projects/internship-notebook/hero-tour.gif',
        poster: '/projects/internship-notebook/demo-tour-poster.jpg',
        alt: {
          en: '30-second animated tour of My Internship Notebook showing job clipping, pipeline board, and mock interview coach',
          zh: 'My Internship Notebook 30 秒动态功能导览 GIF',
        },
        caption: {
          en: '30-second product tour: 1-click clipper, Kanban pipeline, timed mock coach & daily openings',
          zh: '30 秒核心流演示：一键职位剪藏、看板推进、模拟面试教练与每日北美岗位墙',
        },
        width: 720,
        height: 405,
      },
      {
        kind: 'video',
        src: '/projects/internship-notebook/demo-tour.mp4',
        poster: '/projects/internship-notebook/demo-tour-poster.jpg',
        alt: {
          en: 'Full HD video walkthrough of My Internship Notebook',
          zh: 'My Internship Notebook 高清演示视频',
        },
        caption: {
          en: 'HD video walkthrough of the live PWA at internshipnotebook.app',
          zh: '线上 PWA（internshipnotebook.app）高清交互演示视频',
        },
      },
    ],
    coverIndex: 0,
    status: 'shipped',
  },

  /* ───────────────────────── Chapter 03: Pebble AI Study Tutor ───────────────────────── */
  {
    id: 'pebble',
    chapter: '03',
    tabColor: '#d97706',
    shortTitle: {
      en: 'Pebble AI',
      zh: 'Pebble 助教',
    },
    title: {
      en: 'Pebble — Chrome Side-Panel AI Study Tutor',
      zh: 'Pebble — 浏览器侧边栏 AI 学习助教与养成伙伴',
    },
    tagline: {
      en: 'Unified React 19 + TypeScript Chrome MV3 Side Panel & web tutor with multi-provider BYOK, Socratic KaTeX Q&A, FSRS-4.5 spaced repetition, and an evolving study pet.',
      zh: '单代码库同时编译为 Chrome MV3 侧边栏插件与 Web 应用：多模型 BYOK、苏格拉底式 KaTeX 辅导、FSRS-4.5 间隔重复与四阶段学习宠物。',
    },
    summary: {
      en: 'Turns any webpage, YouTube lecture, screenshot, or course PDF into an active-recall study session right beside your reading—zero copy-pasting. A single React 19 + TypeScript + Tailwind v4 codebase targets both Chrome Manifest V3 Side Panel and standalone web, supporting Bring-Your-Own-Key inference across Gemini, OpenRouter, local Ollama, OpenAI, Claude, and a local CLI subscription bridge.',
      zh: '把正在浏览的任意网页、YouTube 课程视频、图表截图或课件 PDF 即刻转化为身旁的互动学习空间，彻底告别反复复制粘贴。单一 React 19 + TypeScript + Tailwind v4 代码库双端编译为 Chrome MV3 侧边栏与 Web 工作台，采用纯本地 BYOK 架构直连 Gemini、OpenRouter、本地 Ollama、OpenAI、Claude 及本地 CLI 订阅桥接。',
    },
    role: {
      en: 'Creator & Lead Frontend / Extension Engineer',
      zh: '独立作者与前端/插件架构师',
    },
    period: {
      en: '2026 · v2.3.0 Released',
      zh: '2026 年 · 已发布 v2.3.0',
    },
    stack: ['React 19', 'TypeScript', 'Chrome MV3 Side Panel', 'Tailwind v4', 'KaTeX', 'FSRS-4.5', 'BYOK Multi-LLM', 'Vite'],
    highlights: [
      {
        en: 'Dual-target Vite build compiles one shared React 19 codebase into both a Chrome MV3 Side Panel extension (with active-tab DOM extraction, YouTube timestamped captions, tab screenshot vision, and right-click Highlight-to-Ask) and a standalone web app.',
        zh: '基于双目标 Vite 构建管线，一套 React 19 代码同时产出 Chrome MV3 侧边栏插件（支持当前页正文与 YouTube 时间轴字幕提取、一键截屏识图、划词右键提问）与独立 Web 沙盒。',
      },
      {
        en: 'Designed a privacy-first BYOK inference layer (`aiClient`) supporting 6+ backends—Gemini free tier, OpenRouter, 100% local Ollama/LM Studio, OpenAI, Claude native PDFs, plus an optional loopback CLI bridge (`127.0.0.1:4318`).',
        zh: '设计隐私优先的多模型 BYOK 推理层，API Key 仅存本地浏览器，支持 Gemini、OpenRouter、完全离线 Ollama/LM Studio、OpenAI、Claude 原生 PDF 及本地 `127.0.0.1:4318` CLI 桥接。',
      },
      {
        en: 'Implemented Socratic vs. Direct tutoring calibrated to AP/Undergrad/Grad depth, full KaTeX math rendering, AI-graded quizzes, an FSRS-4.5 spaced-repetition scheduler, and 1-click Anki MathJax TSV export.',
        zh: '实现高中/本科/研究生分档的苏格拉底启发式辅导、完整 KaTeX 公式渲染、主观题 AI 概念批改、FSRS-4.5 间隔重复调度算法及一键 Anki MathJax 牌组导出。',
      },
      {
        en: 'Crafted an interactive 4-stage companion pet habitat (Seedling → Sproutling → Leafkin → Scholar) tied to Pomodoro focus sessions, daily missions, and study analytics.',
        zh: '结合番茄钟专注计时、每日任务与 7 天学习曲线，打造四阶段进化宠物栖息地（Seedling → Sproutling → Leafkin → Scholar），提升持续复习动力。',
      },
    ],
    metrics: [
      { value: '6+ LLMs', label: { en: 'Cloud BYOK + Local Ollama', zh: '云端 BYOK + 本地模型' } },
      { value: 'FSRS-4.5', label: { en: 'Spaced Repetition + Anki', zh: '间隔重复与 Anki 导出' } },
      { value: 'v2.3.0', label: { en: 'Packaged MV3 Release', zh: '已打包发布 MV3 版本' } },
      { value: '4 Stages', label: { en: 'Evolving Companion Pet', zh: '四阶段养成学习伙伴' } },
    ],
    links: [
      {
        kind: 'github',
        label: { en: 'GitHub Repository', zh: '查看 GitHub 仓库' },
        href: 'https://github.com/will-iam08/Pebble-Personal-Ai-Tutor',
      },
      {
        kind: 'store',
        label: { en: 'Latest Extension Release', zh: '下载最新插件包' },
        href: 'https://github.com/will-iam08/Pebble-Personal-Ai-Tutor/releases/latest',
      },
    ],
    media: [
      {
        kind: 'image',
        src: '/projects/pebble/screenshot.png',
        alt: {
          en: 'Pebble Chrome Side Panel interface displaying structured AI lecture summary, KaTeX math, and companion pet',
          zh: 'Pebble Chrome 侧边栏主界面：结构化课程摘要、公式渲染与学习宠物',
        },
        caption: {
          en: 'Chrome Side Panel workspace: live lecture summary, quizzes, flashcards & Pebble companion',
          zh: 'Chrome 侧边栏学习空间：摘要、测验、闪卡与 Pebble 互动宠物同屏协作',
        },
        width: 1280,
        height: 800,
      },
      {
        kind: 'image',
        src: '/projects/pebble/promo-banner.png',
        alt: {
          en: 'Pebble Personal AI Study Tutor Chrome Web Store promotional artwork',
          zh: 'Pebble 个人 AI 学习助教 Chrome 商店宣传图',
        },
        caption: {
          en: 'Chrome Web Store listing artwork for Pebble v2.3.0',
          zh: 'Pebble v2.3.0 Chrome 应用商店宣传卡片',
        },
        width: 440,
        height: 280,
      },
    ],
    coverIndex: 0,
    status: 'shipped',
  },

  /* ───────────────────────── Chapter 04: Hardware & Lab Workbench ───────────────────────── */
  {
    id: 'hardware-lab',
    chapter: '04',
    tabColor: '#2563eb',
    shortTitle: {
      en: 'Hardware Lab',
      zh: '硬件实验室',
    },
    title: {
      en: 'Hardware & Lab Workbench — Factory, E-Bike & Sensors',
      zh: '硬件与工程实验室 — 智能分拣线、电助力车与传感器原型',
    },
    tagline: {
      en: 'Fail-safe AI fruit sorting conveyor (Mini Smart Factory), 36V 500W Stealth Bike VESC/OLED cockpit, and multi-bus ESP32 sensor benches.',
      zh: '涵盖失效安全 AI 水果分拣传送带（Mini Smart Factory）、36V 500W 隐形电助力车 VESC/OLED 仪表盘及多总线 ESP32 传感器实验台。',
    },
    summary: {
      en: 'A collection of hands-on ECE mechatronics and embedded firmware builds. Includes the Mini Smart Factory desktop sorting line (HuskyLens 2 AI vision, 5 IR checkpoint sensors, fail-safe Unsure chute, 3 MG996R servo sweep arms, and ILI9341 telemetry display), the Stealth Bike drivetrain & non-blocking 10 FPS SSD1309 OLED speedometer, and dual-I²C + SoftWire sensor prototypes uniting MPU6050 IMU and MAX30105 optical pulse sensing.',
      zh: '汇集多项硬核 ECE 机电一体化与嵌入式固件实践：包括桌面级 Mini Smart Factory 失效安全 AI 质量分拣线（HuskyLens 2 端侧视觉、5 路红外传感器、3 路舵机摆臂与 ILI9341 实时仪表屏）、36V 500W Stealth Bike VESC FOC 驱动方案与 10 FPS 无阻塞 SSD1309 OLED 速度仪表盘，以及同时驱动 OLED + MAX30105 光学心率 + MPU6050 惯导的双 I²C / SoftWire 传感器原型。',
    },
    role: {
      en: 'Embedded Systems & Control Firmware Engineer',
      zh: '嵌入式系统与控制固件工程师',
    },
    period: {
      en: 'Fall 2026 · Ongoing Lab Builds',
      zh: '2026 年秋季 · 持续迭代',
    },
    stack: ['ESP32 / ESP8266', 'Arduino C++', 'HuskyLens 2 AI', 'VESC FOC', 'U8g2 SSD1309', 'ILI9341 TFT', 'MAX30105 PPG', 'MPU6050', 'SoftWire I²C'],
    highlights: [
      {
        en: 'Mini Smart Factory (Fail-Safe Quality Sorting): Architected a 5-sensor E18-D80NK IR checkpoint state machine with 5-frame majority-vote HuskyLens 2 grading (≥ 4/5 consensus); any sensor fault or low confidence defaults safely into the Unsure chute rather than contaminating Good output.',
        zh: 'Mini Smart Factory 失效安全分拣线：设计 5 路 E18-D80NK 红外位置追踪状态机与 HuskyLens 2 五帧投票机制（≥ 4/5 一致才判定）；任意传感器异常或置信度不足时苹果自动落入末端 Unsure 兜底篮，杜绝坏果混入好果。',
      },
      {
        en: 'Stealth Bike Drivetrain & OLED Cockpit (`OLEDDashboard.ino`): Scoped VESC FOC + Hall-sensor closed-loop control for a 36V 500W (22 A peak / 15 A cont.) geared hub motor with crank magnet-ring PAS cadence sensing, and wrote a non-blocking 10 FPS `U8g2` 2.42" SSD1309 dial + 3-bar battery HUD for ESP8266/ESP32.',
        zh: 'Stealth Bike 驱动与仪表盘（`OLEDDashboard.ino`）：梳理 36V 500W（峰值 22 A / 持续 15 A）霍尔轮毂电机的 VESC FOC 与曲柄磁环踏频控制链路，并编写跨 ESP8266/ESP32 的 10 FPS 无阻塞 U8g2 2.42 寸 SSD1309 半圆指针表与电量条 UI。',
      },
      {
        en: 'Multi-Bus Sensor Workbench (`MPU6050CurlMonitor`): Resolved ESP32 dual-hardware-I²C contention by adding `SoftWire` for 50 Hz MPU6050 register polling alongside SSD1306 OLED and MAX30105 optical PPG (3-second median-filtered BPM + 2-second variance-gated gyro calibration).',
        zh: '多总线传感器实验台（`MPU6050CurlMonitor`）：在硬件双 I²C 被 OLED 与 MAX30105 心率传感器占满时引入 `SoftWire` 驱动 50 Hz MPU6050，实现 2 秒方差门控陀螺仪零偏校准与 3 秒中位数滤波 BPM 测算。',
      },
    ],
    metrics: [
      { value: '5 IR + AI', label: { en: 'Fail-Safe Sorting Line', zh: '5 路红外 + 端侧视觉分拣' } },
      { value: '36V 500W', label: { en: 'VESC FOC Hub Drivetrain', zh: 'VESC FOC 轮毂电驱' } },
      { value: '10 FPS', label: { en: 'Non-Blocking OLED HUD', zh: '无阻塞 OLED 仪表刷新' } },
      { value: '3 Buses', label: { en: '2× HW I²C + SoftWire', zh: '双硬件 I²C + 软总线' } },
    ],
    links: [
      {
        kind: 'report',
        label: { en: 'Stealth Bike Report (PDF)', zh: 'Stealth Bike 技术报告 (PDF)' },
        href: '/projects/hardware-lab/stealth-bike-report.pdf',
      },
      {
        kind: 'report',
        label: { en: 'Mini Factory Sorting Plan (PDF)', zh: '智能分拣方案文档 (PDF)' },
        href: '/projects/hardware-lab/mini-smart-factory-sorting-plan.pdf',
      },
      {
        kind: 'github',
        label: { en: 'More on GitHub', zh: '更多开源硬件代码' },
        href: 'https://github.com/will-iam08',
      },
    ],
    media: [
      {
        kind: 'image',
        src: '/projects/hardware-lab/mini-smart-factory-diagram.jpg',
        alt: {
          en: 'Mini Smart Factory fail-safe conveyor layout with 5 IR sensors, HuskyLens 2 AI camera, and 3 servo arms',
          zh: 'Mini Smart Factory 失效安全传送带布局图：5 路红外传感器、AI 摄像头与 3 路舵机摆臂',
        },
        caption: {
          en: 'Mini Smart Factory — Fail-safe hardware architecture (Good / Damaged / Rotten / Unsure chute)',
          zh: 'Mini Smart Factory — 失效安全硬件布局与四级分拣标准（好果 / 损伤 / 腐烂 / 不确定兜底）',
        },
        width: 1200,
        height: 1553,
      },
      {
        kind: 'image',
        src: '/projects/hardware-lab/mini-smart-factory-flow.jpg',
        alt: {
          en: 'Mini Smart Factory state machine flowchart showing 5-frame majority vote and IR checkpoint triggers',
          zh: 'Mini Smart Factory 状态机流程图：5 帧投票一致性校验与红外检查点触发逻辑',
        },
        caption: {
          en: 'Deterministic checkpoint state machine — zero belt-slip timing assumptions',
          zh: '确定性红外检查点状态机——摒弃易漂移的时间估算，精准追踪每颗果实位置',
        },
        width: 1200,
        height: 1553,
      },
      {
        kind: 'image',
        src: '/projects/hardware-lab/stealth-bike-report.jpg',
        alt: {
          en: 'Stealth Bike Firmware status update covering VESC FOC control, 36V 500W hub motor, and PAS cadence architecture',
          zh: 'Stealth Bike 固件架构阶段报告：VESC FOC 控制、36V 500W 轮毂电机与踏频传感器方案',
        },
        caption: {
          en: 'Stealth Bike Firmware status brief — VESC FOC, Hall feedback & crank PAS cadence control',
          zh: 'Stealth Bike 固件方案简报 — VESC FOC、霍尔反馈与曲柄踏频助力控制',
        },
        width: 1200,
        height: 1553,
      },
      {
        kind: 'pdf',
        src: '/projects/hardware-lab/stealth-bike-report.pdf',
        alt: {
          en: 'Downloadable Stealth Bike Firmware status report PDF',
          zh: 'Stealth Bike 固件状态报告原版 PDF',
        },
        caption: {
          en: 'Full Stealth Bike Firmware architecture memo (PDF)',
          zh: 'Stealth Bike 固件架构完整备忘录（PDF）',
        },
      },
    ],
    coverIndex: 0,
    status: 'in-progress',
  },

  /* ───────────────────────── Chapter 05: Under Excavation ───────────────────────── */
  {
    id: 'under-excavation',
    chapter: '05',
    tabColor: '#dc2626',
    shortTitle: {
      en: 'Excavation',
      zh: '地下扩建中',
    },
    title: {
      en: 'Vault 05 — Under Excavation / More to Come',
      zh: '05 号矿道 — 地下扩建中 · 敬请期待',
    },
    tagline: {
      en: 'Barricaded Redstone tunnel reserved for upcoming UWaterloo ECE, systems, and AI engineering builds.',
      zh: '红石封锁矿道已就绪，预留给即将落地的滑铁卢 ECE 硬件、底层系统与 AI 工程新作。',
    },
    summary: {
      en: 'This basement tunnel is intentionally data-driven: appending a new project entry in `src/content/projects.ts` automatically generates a new colored chapter tab in the Lectern Book and powers on a new illuminated display bay along the Redstone hallway. Check back soon—or drop a note on the upstairs Guestbook Sign Wall!',
      zh: '这条红石矿道采用完全数据驱动架构：未来只需在 `src/content/projects.ts` 中新增一条项目记录，讲台目录书便会自动多出一枚彩色章节书签，地下室红石走廊也会点亮一座全新展台。欢迎持续关注，或回到一层留言告示牌墙留下你的足迹！',
    },
    role: {
      en: 'Next Engineering Expedition',
      zh: '下一项工程探索',
    },
    period: {
      en: 'In Progress · 2027+',
      zh: '持续扩建中 · 2027+',
    },
    stack: ['Data-Driven Slot', 'Systems & Firmware', 'AI Tooling', 'Cloudflare Edge'],
    highlights: [
      {
        en: 'Data-driven portfolio slot: adding one entry to `src/content/projects.ts` spawns a new Lectern Book chapter and 3D Basement Redstone Bay automatically.',
        zh: '数据驱动扩展槽位：在 `src/content/projects.ts` 新增一项即可自动生成讲台书新章节与 3D 地下室新展台。',
      },
      {
        en: 'On the workbench next: deeper embedded RTOS/PCB builds, Spring Boot & PostgreSQL backend adapters, and developer tooling experiments.',
        zh: '即将进入实验台的方向：更深度的嵌入式 RTOS / PCB 硬件设计、Spring Boot + PostgreSQL 后端架构及开发者工具实验。',
      },
      {
        en: 'Hiring for SWE, Firmware, or Full-Stack Co-op? Open the Resume Chest upstairs or send a message via the Raven Mail Desk.',
        zh: '正在寻找 SWE、嵌入式固件或全栈 Co-op 实习生？欢迎打开一层简历宝箱，或前往联系信箱台直接沟通！',
      },
    ],
    metrics: [
      { value: 'Bay 05+', label: { en: 'Expandable Tunnel Slot', zh: '可扩展矿道展位' } },
      { value: '1 File', label: { en: 'To Publish New Project', zh: '单文件配置即上线' } },
      { value: '2027', label: { en: 'Next Co-op Term Target', zh: '下一期 Co-op 目标' } },
    ],
    links: [
      {
        kind: 'github',
        label: { en: 'Follow on GitHub', zh: '关注 GitHub 动态' },
        href: 'https://github.com/will-iam08',
      },
    ],
    media: [
      {
        kind: 'image',
        src: '/projects/under-excavation/excavation-blueprint.png',
        alt: {
          en: 'Deepslate and redstone blueprint schematic for Vault 05 Under Excavation minecart tunnel',
          zh: '05 号地下扩建红石矿道深板岩工程蓝图',
        },
        caption: {
          en: 'Vault 05 Redstone excavation blueprint — next build loading soon',
          zh: '05 号红石扩建矿道蓝图 — 新项目即将点亮',
        },
        width: 1200,
        height: 675,
      },
    ],
    coverIndex: 0,
    status: 'under-excavation',
  },
]
