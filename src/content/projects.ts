/**
 * Portfolio chapters 01–05 (data-driven).
 * OWNED BY NEON — facts verified against William Li's technical resume and project repositories.
 *
 * To add a future project:
 *   1. Drop optimized media into `public/projects/<slug>/`.
 *   2. Insert a new `Project` object before chapter `'05'` (or bump `'05'` to `'06'`).
 *   3. The Lectern Book tabs and Basement Redstone Bays automatically pick it up.
 */
import type { Project } from '@/types/portfolio'

export const projects: Project[] = [
  /* ───────────────────────── Chapter 01: MotionTrack ───────────────────────── */
  {
    id: 'motion-track',
    chapter: '01',
    tabColor: '#0f766e',
    shortTitle: {
      en: 'MotionTrack',
      zh: '康复穿戴系统',
    },
    title: {
      en: 'MotionTrack — Forearm Exercise Wearable & Clinical Portal',
      zh: 'MotionTrack — 前臂康复穿戴与临床追踪平台',
    },
    tagline: {
      en: 'ESP32 + MPU6050 forearm wearable firmware (90–100% rep detection) and React/Express/SQLite clinical portals built by a 4-member team.',
      zh: '4 人团队打造的老年康复追踪系统：负责 ESP32 + MPU6050 穿戴固件（测试识别率 90–100%）与 React/Express/SQLite 三端临床门户。',
    },
    summary: {
      en: 'Built by a 4-member team for older adults’ exercise programs. I programmed the ESP32 firmware and helped wire the MPU6050 forearm wearable—implementing per-exercise rep rules with timing and symmetry checks that keep counting on-device even when Bluetooth drops—and built the React + Express + SQLite dashboard with patient, doctor, and admin portals.',
      zh: '由 4 人团队面向老年康复训练项目联合打造。我负责编写 ESP32 固件并参与前臂 MPU6050 穿戴设备接线，为弯举、推举与划船设计了带时序与对称性校验的计数规则，在蓝牙断连时仍可在设备端持续计数；同时开发了基于 React + Express + SQLite 的患者、医生与管理员三端临床看板。',
    },
    role: {
      en: 'ESP32 Firmware & Full-Stack Dashboard Developer (4-Member Team)',
      zh: 'ESP32 固件与全栈看板开发（4 人团队）',
    },
    period: {
      en: 'Oct 2026 – Nov 2026',
      zh: '2026 年 10 月 – 2026 年 11 月',
    },
    stack: ['ESP32', 'MPU6050', 'SSD1306 OLED', 'BLE', 'React', 'Express', 'SQLite', 'C++'],
    highlights: [
      {
        en: 'Programmed the ESP32 firmware and helped wire the MPU6050 forearm wearable for older adults’ exercise programs, counting biceps curls, shoulder presses, and back rows with 90–100% rep detection in testing.',
        zh: '编写 ESP32 固件并参与前臂穿戴设备硬件接线，基于 MPU6050 识别弯举、推举与划船三类动作，在测试中达到 90–100% 重复次数识别率。',
      },
      {
        en: 'Wrote per-exercise rep rules with timing and symmetry checks that reject shallow lifts and rushed returns, while keeping rep counting running locally on-device whenever Bluetooth disconnects.',
        zh: '针对不同动作编写带时长与往返对称性校验的计数规则，有效过滤半程抬举与过快回落，并保证蓝牙断连时设备端继续本地计数不丢进度。',
      },
      {
        en: 'Built the React and Express clinical dashboard backed by SQLite with Patient, Doctor, and Admin portals where clinicians configure care-plan rep targets and review completed workouts.',
        zh: '基于 React、Express 与 SQLite 开发患者、医生、管理员三端临床门户，支持临床人员在康复计划中设定目标次数并复盘训练记录。',
      },
      {
        en: 'Covered the web platform with 68 automated backend tests and 84 frontend tests across care-plan validation, role access, triage filters, and workout history.',
        zh: '为 Web 平台建立 68 项后端测试与 84 项前端测试，覆盖权限角色、康复计划校验、分诊筛选与训练历史汇总。',
      },
    ],
    metrics: [
      { value: '90–100%', label: { en: 'Rep Detection in Testing', zh: '测试动作识别率' } },
      { value: '68 + 84', label: { en: 'Backend & Frontend Tests', zh: '后端与前端测试数' } },
      { value: '4-Member', label: { en: 'Hardware + Software Team', zh: '软硬件协作团队' } },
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
          en: 'MotionTrack team forearm wearable enclosure CAD render with OLED rep display',
          zh: 'MotionTrack 团队前臂穿戴外壳 CAD 渲染图与 OLED 实时计数显示',
        },
        caption: {
          en: 'Team forearm wearable enclosure concept with on-device SSD1306 OLED rep counter',
          zh: '团队前臂穿戴外壳与板载 SSD1306 OLED 实时计数显示',
        },
        width: 1200,
        height: 600,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/hardware-architecture.png',
        alt: {
          en: 'Hardware wiring diagram connecting MPU6050, ESP32 DevKit V1, SSD1306 OLED, power rail, and BLE companion',
          zh: '硬件电路与接线架构图：MPU6050、ESP32、SSD1306 OLED、供电与 BLE 伴侣端',
        },
        caption: {
          en: 'Wearable hardware architecture: ESP32 + MPU6050 + SSD1306 OLED over I²C with BLE link',
          zh: '穿戴端硬件架构：ESP32 + MPU6050 + SSD1306 OLED（I²C 总线）与 BLE 通信',
        },
        width: 1400,
        height: 788,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/software-architecture.png',
        alt: {
          en: 'System software data flow from ESP32 BLE to mobile sync, Express API, SQLite, and React portals',
          zh: '系统软件数据流图：ESP32 BLE → 移动端同步 → Express API → SQLite → React 门户',
        },
        caption: {
          en: 'End-to-end workout telemetry flow into Express API, SQLite storage, and clinical portals',
          zh: '端到端训练数据链路：设备计数同步至 Express API、SQLite 存储与临床端看板',
        },
        width: 1400,
        height: 788,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/mobile-pulse.jpg',
        alt: {
          en: 'MotionTrack team companion mobile screen for workout pulse check-in',
          zh: 'MotionTrack 团队移动端心率检查界面截图',
        },
        caption: {
          en: 'Team companion app view for pre/post-set pulse check-ins synced to the portal',
          zh: '团队伴侣端应用界面：运动前后脉搏记录并同步至临床看板',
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
          en: 'Patient portal live workout view with prescribed rep targets',
          zh: '患者端实时训练视图与康复目标进度追踪',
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
          en: 'Doctor portal for cohort triage, care-plan rep targets, and workout review',
          zh: '医生端随访分诊台、康复目标设定与训练记录复盘',
        },
        width: 1280,
        height: 1180,
      },
      {
        kind: 'video',
        src: '/projects/motion-track/motion-track-demo.mp4',
        poster: '/projects/motion-track/interactive-showcase.png',
        alt: {
          en: '31-second MotionTrack system walkthrough demo video',
          zh: 'MotionTrack 31 秒全流程系统演示视频',
        },
        caption: {
          en: '31-second walkthrough: wrist-sensor simulator, live workout, and clinical portals',
          zh: '31 秒端到端演示：腕部传感器仿真、实时训练与医生/管理员工作台',
        },
        width: 1280,
        height: 720,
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
      en: 'My Internship Notebook — Offline PWA, Cloud Sync & Java API',
      zh: 'My Internship Notebook — 离线优先实习手账、云同步与 Java API',
    },
    tagline: {
      en: 'Offline-capable JavaScript PWA (6 registered users, daily 150-listing feed), Supabase/PostgreSQL RLS sync, dependency-free Java REST API, and 440+ CI tests.',
      zh: '已上线离线优先 PWA（6 位注册用户、每日 150 条岗位更新），集成 Supabase/PostgreSQL 行级安全云同步、零依赖 Java REST API 与 440+ CI 测试。',
    },
    summary: {
      en: 'Built and deployed an offline-capable JavaScript PWA (internshipnotebook.app), now used by 6 registered users, to track applications, deadlines, and interviews alongside an automated daily feed of up to 150 internship listings. Supports opt-in Supabase (PostgREST) cloud sync protected by PostgreSQL row-level security and a stale-save rejection trigger, plus a dependency-free Java REST API for local self-hosted storage.',
      zh: '独立开发并上线离线可用的 JavaScript 实习手账 PWA（internshipnotebook.app），目前已有 6 位注册用户使用，用于管理投递、截止日期与面试准备，并每日自动聚合最多 150 条实习岗位。支持基于 Supabase（PostgREST）与 PostgreSQL 行级安全（RLS）的可选云同步及过期写入拦截触发器，同时提供零依赖 Java REST API 本地版本，方便无云端账号本地保存数据。',
    },
    role: {
      en: 'Creator & Sole Full-Stack Engineer',
      zh: '独立作者与全栈工程师',
    },
    period: {
      en: 'Sep 2026 – Present',
      zh: '2026 年 9 月 – 至今',
    },
    stack: ['Java', 'JavaScript', 'Supabase', 'PostgreSQL', 'PWA', 'Playwright', 'GitHub Actions', 'Chrome / Edge / Firefox MV3'],
    highlights: [
      {
        en: 'Built and deployed an offline-capable JavaScript PWA with zero runtime browser dependencies, used by 6 registered users, featuring Kanban tracking, interview prep, and an automated daily feed of up to 150 internship listings.',
        zh: '开发并上线零浏览器运行时依赖的离线优先 JavaScript PWA（现有 6 位注册用户），提供看板追踪、面试准备与每日自动更新最多 150 条实习岗位列表。',
      },
      {
        en: 'Implemented sign-in and cloud sync on Supabase (PostgREST) with PostgreSQL row-level security so users can only access their own notebook, paired with a database trigger that rejects stale saves.',
        zh: '基于 Supabase（PostgREST）与 PostgreSQL 行级安全（RLS）实现账号登录与云同步，确保用户仅能访问个人数据，并编写数据库触发器拦截并发过期覆盖。',
      },
      {
        en: 'Developed a dependency-free Java REST API for the local edition so users can keep application records on their own machine without creating a cloud account, alongside a cross-browser MV3 Save Jobs extension.',
        zh: '编写零外部依赖的 Java REST API 本地版，让用户无需云账号即可在本地持久化记录，并配套 Chrome/Edge/Firefox 跨浏览器 MV3 职位剪藏插件。',
      },
      {
        en: 'Gated deployments in GitHub Actions on 320+ Node.js unit tests, 120+ Playwright end-to-end tests across desktop Chromium and mobile WebKit, and Java API & security test suites.',
        zh: '在 GitHub Actions 中设置发布门禁，每次部署均通过 320+ Node.js 单元测试、120+ 覆盖桌面 Chromium 与移动端 WebKit 的 Playwright E2E 测试及 Java API 安全测试。',
      },
    ],
    metrics: [
      { value: '6 Users', label: { en: 'Registered Live Users', zh: '线上注册用户' } },
      { value: '320+ / 120+', label: { en: 'Node Unit / E2E Tests', zh: 'Node 单元 / E2E 测试' } },
      { value: '150 / day', label: { en: 'Automated Listings Feed', zh: '每日自动更新岗位' } },
      { value: '0 Deps', label: { en: 'Browser PWA & Java API', zh: '前端与 Java API 零依赖' } },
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
          en: 'Offline-capable paper-notebook PWA with 5-stage Kanban, daily listings feed & interview coach',
          zh: '离线优先纸质手账风 PWA：五列看板、每日北美岗位流与模拟面试教练',
        },
        width: 1200,
        height: 600,
      },
      {
        kind: 'video',
        src: '/projects/internship-notebook/demo-tour.mp4',
        poster: '/projects/internship-notebook/demo-tour-poster.jpg',
        alt: {
          en: '30-second product tour video of My Internship Notebook showing job clipping, pipeline board, and mock interview coach',
          zh: 'My Internship Notebook 30 秒产品功能导览视频',
        },
        caption: {
          en: '30-second product tour: 1-click clipper, Kanban pipeline, timed mock coach & daily openings',
          zh: '30 秒核心流演示：一键职位剪藏、看板推进、模拟面试教练与每日岗位墙',
        },
        width: 1280,
        height: 720,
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
      zh: 'Pebble — Chrome 侧边栏 AI 学习助教与养成伙伴',
    },
    tagline: {
      en: 'Unified React 19 + TypeScript Chrome MV3 Side Panel & web tutor with multi-provider BYOK, KaTeX Socratic Q&A, FSRS-4.5 flashcards, and a study pet.',
      zh: '单代码库编译为 Chrome MV3 侧边栏与 Web 应用：多模型 BYOK、KaTeX 苏格拉底辅导、FSRS-4.5 间隔重复与学习伙伴宠物。',
    },
    summary: {
      en: 'An open-source study companion that turns webpages, YouTube lecture transcripts, screenshots, or course PDFs into active-recall sessions right inside the Chrome Side Panel. One React 19 + TypeScript + Tailwind v4 codebase builds both the MV3 extension (manifest v2.3.0) and a standalone web workspace, with client-side BYOK inference across Gemini, OpenRouter, OpenAI, Anthropic Claude, local Ollama, and an optional local CLI bridge.',
      zh: '开源浏览器学习助教，将当前阅读的网页、YouTube 课程字幕、图表截图或课件 PDF 直接转化为 Chrome 侧边栏内的主动回忆练习。单一 React 19 + TypeScript + Tailwind v4 代码库双端编译为 MV3 插件（manifest v2.3.0）与 Web 工作台，支持纯本地 BYOK 直连 Gemini、OpenRouter、OpenAI、Claude、本地 Ollama 及可选本地 CLI 桥接。',
    },
    role: {
      en: 'Creator & Frontend / Extension Developer',
      zh: '作者与前端 / 插件开发者',
    },
    period: {
      en: '2026 · Open-Source Side Project',
      zh: '2026 年 · 开源个人项目',
    },
    stack: ['React 19', 'TypeScript', 'Chrome MV3 Side Panel', 'Tailwind v4', 'KaTeX', 'FSRS-4.5', 'Vite'],
    highlights: [
      {
        en: 'Dual-target Vite build compiles one React 19 + TypeScript codebase into both a Chrome MV3 Side Panel extension (active-tab DOM extraction, YouTube captions, tab screenshots, and right-click Highlight-to-Ask) and a standalone web app.',
        zh: '双目标 Vite 构建管线将一套 React 19 + TypeScript 代码同时编译为 Chrome MV3 侧边栏插件（支持正文与 YouTube 字幕提取、截屏识图与划词右键提问）及独立 Web 应用。',
      },
      {
        en: 'Built a client-side BYOK inference layer (`aiClient.ts`) supporting 7 provider modes: Google Gemini (native PDF), OpenRouter, OpenAI, Anthropic Claude (native PDF), local Ollama/LM Studio, an optional local CLI bridge, and a local dev proxy.',
        zh: '实现纯浏览器端 BYOK 推理层（`aiClient.ts`），支持 7 种模型接入模式：Google Gemini（原生 PDF）、OpenRouter、OpenAI、Anthropic Claude（原生 PDF）、本地 Ollama/LM Studio、可选本地 CLI 桥接与本地开发代理。',
      },
      {
        en: 'Implemented Socratic vs. Direct tutoring with KaTeX math rendering, AI-graded quizzes, an FSRS-4.5 spaced-repetition scheduler (`fsrs.ts`), and Anki MathJax TSV export covered by unit tests.',
        zh: '实现苏格拉底启发式与直接讲解双模式、KaTeX 数学公式渲染、AI 测验批改、FSRS-4.5 间隔重复调度算法（`fsrs.ts`）与带单元测试覆盖的 Anki MathJax TSV 导出。',
      },
      {
        en: 'Added a 4-stage evolving companion pet habitat (Seedling → Sproutling → Leafkin → Scholar), Pomodoro timer, daily missions, and study analytics charts.',
        zh: '集成四阶段进化学习宠物栖息地（Seedling → Sproutling → Leafkin → Scholar）、番茄钟专注计时、每日任务与学习数据图表。',
      },
    ],
    metrics: [
      { value: '7 Modes', label: { en: 'Cloud BYOK + Local Ollama', zh: '云端 BYOK 与本地接入' } },
      { value: 'FSRS-4.5', label: { en: 'Spaced Repetition + Anki', zh: '间隔重复与 Anki 导出' } },
      { value: 'MV3 v2.3', label: { en: 'Chrome Side Panel Build', zh: 'Chrome 侧边栏插件' } },
      { value: '4 Stages', label: { en: 'Evolving Study Companion', zh: '四阶段养成学习伙伴' } },
    ],
    links: [
      {
        kind: 'github',
        label: { en: 'GitHub Repository', zh: '查看 GitHub 仓库' },
        href: 'https://github.com/will-iam08/Pebble-Personal-Ai-Tutor',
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
          en: 'Chrome Side Panel workspace: lecture summaries, quizzes, flashcards & Pebble companion',
          zh: 'Chrome 侧边栏学习空间：摘要、测验、闪卡与 Pebble 互动宠物同屏协作',
        },
        width: 1280,
        height: 800,
      },
      {
        kind: 'image',
        src: '/projects/pebble/promo-banner.png',
        alt: {
          en: 'Pebble Personal AI Study Tutor promotional banner artwork',
          zh: 'Pebble 个人 AI 学习助教宣传卡片图',
        },
        caption: {
          en: 'Extension promotional tile artwork for Pebble AI Study Tutor',
          zh: 'Pebble 个人 AI 学习助教插件宣传卡片',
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
      en: 'Electrium Mobility & Hardware Lab Workbench',
      zh: 'Electrium Mobility 电助力车固件与硬件实验台',
    },
    tagline: {
      en: 'Firmware Subteam Lead (10 members) on Electrium Mobility’s Stealth Bike (VESC & ESP32/SSD1309 OLED bring-up), plus Mini Smart Factory & sensor bench prototypes.',
      zh: '滑铁卢 Electrium Mobility 10 人固件子团队负责人（负责 Stealth Bike 既有固件迭代、VESC 联调与 ESP32/SSD1309 OLED 测试验证），并收录智能分拣线与传感器原型。',
    },
    summary: {
      en: 'At University of Waterloo’s Electrium Mobility design team, I lead a 10-member firmware subteam for the Stealth Bike—a pedal-assist electric bike that adjusts motor power to the rider’s pedaling with a speed cap and brakes—coordinating prior-year code updates, VESC motor controller integration, and repeatable ESP32 + 128×64 SSD1309 OLED software-I²C validation. Also showcases lab builds including the Mini Smart Factory fail-safe sorting design and dual-I²C sensor benches.',
      zh: '在滑铁卢大学 Electrium Mobility 工程设计队中担任 Stealth Bike（带限速与制动保护的踏频助力电动自行车）10 人固件子团队负责人，统筹往年固件升级与 VESC 电机控制器集成，并编写可复现的 ESP32 软 I²C（U8g2）128×64 SSD1309 OLED 接线配置测试方案、排查初始化与烧录故障。同时收录 Mini Smart Factory 失效安全分拣方案与多总线传感器实验原型。',
    },
    role: {
      en: 'Firmware Subteam Lead (Electrium Mobility) & Embedded Lab Builder',
      zh: 'Electrium Mobility 固件子团队负责人 & 嵌入式实验开发',
    },
    period: {
      en: 'Sep 2026 – Present',
      zh: '2026 年 9 月 – 至今',
    },
    stack: ['ESP32', 'ESP8266', 'Arduino', 'C++', 'VESC', 'U8g2 SSD1309', 'Software I²C', 'HuskyLens 2', 'MPU6050'],
    highlights: [
      {
        en: 'Electrium Mobility — Firmware Subteam Lead (Sep 2026 – Present): Lead a 10-member firmware subteam for the Stealth Bike (pedal-assist e-bike with speed cap and brakes), coordinating prior-year code updates and VESC motor controller integration.',
        zh: 'Electrium Mobility 固件子团队负责人（2026 年 9 月至今）：带领 10 人固件团队推进 Stealth Bike（带限速与刹车的踏频助力电单车）固件研发，统筹往年代码升级与 VESC 电机控制器集成。',
      },
      {
        en: 'OLED Display Validation (`OLEDDashboard.ino`): Laid out a repeatable test plan to validate wiring and configuration of a 128×64 SSD1309 OLED on an ESP32 over software I²C (U8g2), and debugged its initialization and upload issues before integration.',
        zh: 'OLED 仪表验证（`OLEDDashboard.ino`）：制定可复现的测试方案以验证 ESP32 经软件 I²C（U8g2）驱动 128×64 SSD1309 OLED 的接线与配置，并在系统集成前定位修复初始化与烧录问题。',
      },
      {
        en: 'Mini Smart Factory Quality-Sorting Design: Designed a fail-safe 5-IR checkpoint conveyor state machine with HuskyLens 2 majority-vote grading (≥ 4/5 consensus) and 3 servo sweep arms so any fault or uncertainty defaults safely to the Unsure chute.',
        zh: 'Mini Smart Factory 质量分拣方案：设计 5 路红外检查点传送带状态机、HuskyLens 2 五帧投票（≥ 4/5 一致）与 3 路舵机摆臂方案，确保任意异常或不确定果实自动落入 Unsure 兜底通道。',
      },
      {
        en: 'Multi-Bus Sensor Prototyping (`MPU6050CurlMonitor`): Combined SSD1306 OLED, MAX30105 optical pulse sensor, and 50 Hz MPU6050 IMU on one ESP32 using both hardware I²C buses plus `SoftWire` with gyro bias calibration.',
        zh: '多总线传感器实验（`MPU6050CurlMonitor`）：在单块 ESP32 上结合双硬件 I²C 与 `SoftWire` 软总线并行驱动 SSD1306 OLED、MAX30105 光学脉搏传感器与 50 Hz MPU6050 惯导并完成零偏校准。',
      },
    ],
    metrics: [
      { value: '10-Member', label: { en: 'Electrium Firmware Team', zh: 'Electrium 固件子团队' } },
      { value: '128×64', label: { en: 'SSD1309 OLED · SW I²C', zh: 'SSD1309 软 I²C 屏验' } },
      { value: 'VESC', label: { en: 'Motor Controller Sync', zh: 'VESC 控制器集成' } },
      { value: '5 IR + AI', label: { en: 'Fail-Safe Sorting Plan', zh: '失效安全分拣方案' } },
    ],
    links: [
      {
        kind: 'report',
        label: { en: 'Stealth Bike Status Brief (PDF)', zh: 'Stealth Bike 固件简报 (PDF)' },
        href: '/projects/hardware-lab/stealth-bike-report.pdf',
      },
      {
        kind: 'report',
        label: { en: 'Mini Factory Sorting Plan (PDF)', zh: '智能分拣方案文档 (PDF)' },
        href: '/projects/hardware-lab/mini-smart-factory-sorting-plan.pdf',
      },
      {
        kind: 'github',
        label: { en: 'More on GitHub', zh: '更多开源代码' },
        href: 'https://github.com/will-iam08',
      },
    ],
    media: [
      {
        kind: 'image',
        src: '/projects/hardware-lab/stealth-bike-report.jpg',
        alt: {
          en: 'Stealth Bike Firmware status update covering VESC controller research, cadence sensor, and integration plan',
          zh: 'Stealth Bike 固件阶段进展报告：VESC 电机控制器调研、踏频传感器与集成计划',
        },
        caption: {
          en: 'Electrium Mobility Stealth Bike — Firmware status brief on VESC & cadence integration',
          zh: 'Electrium Mobility Stealth Bike — VESC 与踏频助力固件集成进展简报',
        },
        width: 1200,
        height: 1553,
      },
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
        kind: 'pdf',
        src: '/projects/hardware-lab/stealth-bike-report.pdf',
        alt: {
          en: 'Downloadable Stealth Bike Firmware status report PDF',
          zh: 'Stealth Bike 固件状态报告原版 PDF',
        },
        caption: {
          en: 'Full Stealth Bike Firmware status memo (PDF)',
          zh: 'Stealth Bike 固件进展完整备忘录（PDF）',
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
      en: 'Barricaded Redstone tunnel reserved for upcoming Computer Engineering, firmware, and software builds.',
      zh: '红石封锁矿道已就绪，预留给即将落地的计算机工程、固件与全栈软件新作。',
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
      en: 'Ongoing',
      zh: '持续扩建中',
    },
    stack: ['Data-Driven Slot', 'Embedded Firmware', 'Full-Stack Systems', 'Cloudflare Edge'],
    highlights: [
      {
        en: 'Data-driven portfolio slot: adding one entry to `src/content/projects.ts` spawns a new Lectern Book chapter and 3D Basement Redstone Bay automatically.',
        zh: '数据驱动扩展槽位：在 `src/content/projects.ts` 新增一项即可自动生成讲台书新章节与 3D 地下室新展台。',
      },
      {
        en: 'Up next: Stealth Bike VESC + OLED hardware integration milestones, PostgreSQL backend adapters, and new Computer Engineering lab builds.',
        zh: '即将进入实验台的方向：Stealth Bike VESC 与 OLED 实车联调里程碑、PostgreSQL 后端扩展及更多计算机工程实验作品。',
      },
      {
        en: 'Hiring for SWE, Firmware, or Hardware Co-op? Open the Resume Chest upstairs or send a message via the Raven Mail Desk.',
        zh: '正在招聘 SWE、嵌入式固件或硬件 Co-op 实习生？欢迎打开一层简历宝箱，或前往联系信箱台直接沟通！',
      },
    ],
    metrics: [
      { value: 'Bay 05+', label: { en: 'Expandable Tunnel Slot', zh: '可扩展矿道展位' } },
      { value: '1 File', label: { en: 'To Publish New Project', zh: '单文件配置即上线' } },
      { value: 'Co-op', label: { en: 'SWE · Firmware · Hardware', zh: '软件·固件·硬件实习' } },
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
