/**
 * Portfolio chapters 01–05 (data-driven, v3 Neon Noir Lab).
 * OWNED BY NEON — facts verified against William Li's technical resume and project repositories.
 * Written with short paragraphs and tight bullet lines for crisp data-shard display.
 *
 * To add a future project:
 *   1. Drop optimized media into `public/projects/<slug>/`.
 *   2. Insert a new `Project` object before chapter `'05'` (or bump `'05'` to `'06'`).
 *   3. The Lab Terminal data shards and Server-Room Bays automatically pick it up.
 */
import type { Project } from '@/types/portfolio'

export const projects: Project[] = [
  /* ───────────────────────── Chapter 01: MotionTrack ───────────────────────── */
  {
    id: 'motion-track',
    chapter: '01',
    tabColor: '#00e5ff',
    shortTitle: {
      en: 'MotionTrack',
      zh: '康复穿戴系统',
    },
    title: {
      en: 'MotionTrack — Exercise Wearable & Clinical Portal',
      zh: 'MotionTrack — 康复穿戴与临床追踪平台',
    },
    tagline: {
      en: 'ESP32 + MPU6050 forearm wearable firmware (90–100% rep detection) and React/Express/SQLite clinical portals.',
      zh: 'ESP32 + MPU6050 穿戴固件（90–100% 识别率）与 React/Express/SQLite 三端临床门户。',
    },
    summary: {
      en: 'Built by a 4-member team for older adults’ exercise programs. I programmed the ESP32 firmware, helped wire the forearm wearable, and built the React + Express + SQLite dashboard across patient, doctor, and admin portals.',
      zh: '4 人团队面向老年康复训练打造的软硬件系统。我负责编写 ESP32 固件并参与前臂穿戴设备接线，同时开发了基于 React + Express + SQLite 的患者、医生与管理员三端临床看板。',
    },
    role: {
      en: 'ESP32 Firmware & Full-Stack Developer (4-Member Team)',
      zh: 'ESP32 固件与全栈开发（4 人团队）',
    },
    period: {
      en: 'Oct 2026 – Nov 2026',
      zh: '2026 年 10 月 – 2026 年 11 月',
    },
    stack: ['ESP32', 'MPU6050', 'SSD1306 OLED', 'BLE', 'React', 'Express', 'SQLite', 'C++'],
    highlights: [
      {
        en: 'Programmed ESP32 firmware and helped wire an MPU6050 forearm wearable counting curls, presses, and rows at 90–100% detection in testing.',
        zh: '编写 ESP32 固件并参与前臂 MPU6050 设备接线，计数弯举、推举与划船，测试识别率 90–100%。',
      },
      {
        en: 'Wrote per-exercise rep rules with timing and symmetry checks that reject shallow lifts and keep counting on-device if Bluetooth drops.',
        zh: '编写分动作时序与对称性规则，过滤半程抬举与过快回落，蓝牙断连时仍在板端持续计数。',
      },
      {
        en: 'Built Patient, Doctor, and Admin portals in React, Express, and SQLite for clinicians to set care-plan rep targets and review workouts.',
        zh: '基于 React、Express 与 SQLite 构建三端门户，供临床人员设定康复目标并复盘训练记录。',
      },
      {
        en: 'Verified the web platform with 68 backend tests and 84 frontend tests across auth, care plans, and triage views.',
        zh: '编写 68 项后端测试与 84 项前端测试，覆盖权限控制、康复计划校验与分诊视图。',
      },
    ],
    metrics: [
      { value: '90–100%', label: { en: 'Rep Detection', zh: '动作识别率' } },
      { value: '68 + 84', label: { en: 'Backend / Frontend Tests', zh: '前后端测试数' } },
      { value: '4-Member', label: { en: 'Team Build', zh: '协作团队规模' } },
      { value: '3 Portals', label: { en: 'Patient · Doctor · Admin', zh: '三端临床门户' } },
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
          en: 'MotionTrack team forearm wearable enclosure render with OLED rep display',
          zh: 'MotionTrack 团队前臂穿戴外壳渲染图与 OLED 实时计数显示',
        },
        caption: {
          en: 'Team forearm wearable enclosure with on-device SSD1306 OLED rep counter',
          zh: '团队前臂穿戴外壳与板载 SSD1306 OLED 实时计数显示',
        },
        width: 1200,
        height: 600,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/hardware-architecture.png',
        alt: {
          en: 'Hardware wiring diagram connecting MPU6050, ESP32, SSD1306 OLED, and BLE',
          zh: '硬件接线架构图：MPU6050、ESP32、SSD1306 OLED 与 BLE',
        },
        caption: {
          en: 'ESP32 + MPU6050 + SSD1306 OLED over I²C with BLE link',
          zh: 'ESP32 + MPU6050 + SSD1306 OLED（I²C 总线）与 BLE 通信',
        },
        width: 1400,
        height: 788,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/software-architecture.png',
        alt: {
          en: 'Software data flow from ESP32 BLE to Express API, SQLite, and React portals',
          zh: '软件数据流图：ESP32 BLE → Express API → SQLite → React 门户',
        },
        caption: {
          en: 'Workout telemetry pipeline into Express, SQLite, and clinical portals',
          zh: '训练数据同步链路：Express API、SQLite 与临床端看板',
        },
        width: 1400,
        height: 788,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/mobile-pulse.jpg',
        alt: {
          en: 'Team companion mobile view for workout pulse check-ins',
          zh: '团队移动端运动心率检查界面',
        },
        caption: {
          en: 'Team companion view for pre/post-set pulse check-ins',
          zh: '团队伴侣端视图：运动前后脉搏记录与同步',
        },
        width: 1000,
        height: 563,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/patient-live.png',
        alt: {
          en: 'Patient portal showing live rep progress and heart-rate checkpoints',
          zh: '患者端实时训练看板与心率检查点',
        },
        caption: {
          en: 'Patient portal live workout view with prescribed rep targets',
          zh: '患者端实时训练视图与目标次数追踪',
        },
        width: 1280,
        height: 1180,
      },
      {
        kind: 'image',
        src: '/projects/motion-track/doctor-console.png',
        alt: {
          en: 'Doctor console displaying patient triage inbox and workout compliance',
          zh: '医生端临床工作台与患者训练完成度',
        },
        caption: {
          en: 'Doctor portal for cohort triage, care-plan targets, and review',
          zh: '医生端随访分诊台、目标设定与记录复盘',
        },
        width: 1280,
        height: 1180,
      },
      {
        kind: 'video',
        src: '/projects/motion-track/motion-track-demo.mp4',
        poster: '/projects/motion-track/interactive-showcase.png',
        alt: {
          en: '31-second MotionTrack system walkthrough video',
          zh: 'MotionTrack 31 秒系统演示视频',
        },
        caption: {
          en: '31-second walkthrough: sensor simulator, live set, and clinical portals',
          zh: '31 秒演示：传感器仿真、实时训练与临床工作台',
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
    tabColor: '#ff2bd6',
    shortTitle: {
      en: 'Intern Notes',
      zh: '实习手账',
    },
    title: {
      en: 'My Internship Notebook — Offline PWA & Java API',
      zh: 'My Internship Notebook — 离线 PWA 与 Java API',
    },
    tagline: {
      en: 'Offline-capable PWA (6 registered users, 150-listing daily feed), Supabase/PostgreSQL RLS sync, and zero-dep Java REST API.',
      zh: '离线优先 PWA（6 位注册用户、每日 150 条岗位）、Supabase/PostgreSQL RLS 云同步与零依赖 Java REST API。',
    },
    summary: {
      en: 'Deployed offline-capable JavaScript PWA (internshipnotebook.app) used by 6 registered users to track applications, deadlines, and interviews. Pairs opt-in Supabase/PostgreSQL RLS cloud sync with a dependency-free local Java REST API and automated CI gates.',
      zh: '已上线的离线优先 JavaScript 实习手账 PWA（internshipnotebook.app），现有 6 位注册用户管理投递、截止日期与面试。支持 Supabase/PostgreSQL 行级安全云同步与零依赖 Java 本地 REST API。',
    },
    role: {
      en: 'Creator & Sole Full-Stack Engineer',
      zh: '独立作者与全栈工程师',
    },
    period: {
      en: 'Sep 2026 – Present',
      zh: '2026 年 9 月 – 至今',
    },
    stack: ['Java', 'JavaScript', 'Supabase', 'PostgreSQL', 'PWA', 'Playwright', 'GitHub Actions', 'MV3 Extension'],
    highlights: [
      {
        en: 'Shipped a zero-runtime-dependency offline PWA used by 6 registered users, with Kanban tracking and an automated daily feed of up to 150 listings.',
        zh: '上线零前端运行时依赖的离线 PWA（6 位注册用户），提供看板追踪与每日最多 150 条实习岗位流。',
      },
      {
        en: 'Built Supabase (PostgREST) sign-in and cloud sync with PostgreSQL row-level security and a database trigger that rejects stale saves.',
        zh: '基于 Supabase（PostgREST）与 PostgreSQL RLS 实现隔离云同步，并通过数据库触发器拒绝过期覆写。',
      },
      {
        en: 'Developed a dependency-free Java REST API for local storage without a cloud account, plus a Chrome/Edge/Firefox MV3 job clipper.',
        zh: '开发零依赖 Java REST API 支持纯本地保存，并配套三大浏览器 MV3 一键职位剪藏插件。',
      },
      {
        en: 'Gated GitHub Actions deploys on 320+ Node.js unit tests, 120+ Playwright E2E tests (desktop Chromium & mobile WebKit), and Java security tests.',
        zh: 'GitHub Actions 发布门禁覆盖 320+ Node 单元测试、120+ 跨端 Playwright E2E 测试及 Java 安全测试。',
      },
    ],
    metrics: [
      { value: '6 Users', label: { en: 'Registered Live Users', zh: '线上注册用户' } },
      { value: '320+ / 120+', label: { en: 'Unit / Playwright E2E', zh: '单元 / E2E 测试' } },
      { value: '150 / day', label: { en: 'Daily Listings Feed', zh: '每日岗位更新' } },
      { value: '0 Deps', label: { en: 'PWA & Java API', zh: '前后端零依赖' } },
    ],
    links: [
      {
        kind: 'live',
        label: { en: 'Launch Live App', zh: '打开线上应用' },
        href: 'https://internshipnotebook.app/',
      },
      {
        kind: 'demo',
        label: { en: 'Interactive Demo', zh: '免登录演示' },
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
          en: 'My Internship Notebook showcase with spiral notebook, Kanban board, clipper, and mock interview gauge',
          zh: 'My Internship Notebook 主视觉：手账界面、看板、剪藏插件与模拟面试仪表',
        },
        caption: {
          en: 'Offline-capable notebook PWA with 5-stage Kanban & daily listings feed',
          zh: '离线优先手账风 PWA：五列看板与每日北美岗位墙',
        },
        width: 1200,
        height: 600,
      },
      {
        kind: 'video',
        src: '/projects/internship-notebook/demo-tour.mp4',
        poster: '/projects/internship-notebook/demo-tour-poster.jpg',
        alt: {
          en: '30-second product tour video of My Internship Notebook',
          zh: 'My Internship Notebook 30 秒产品导览视频',
        },
        caption: {
          en: '30-second tour: 1-click clipper, Kanban pipeline, mock coach & daily openings',
          zh: '30 秒导览：一键剪藏、看板推进、模拟面试教练与每日岗位',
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
    tabColor: '#ffb000',
    shortTitle: {
      en: 'Pebble AI',
      zh: 'Pebble 助教',
    },
    title: {
      en: 'Pebble — Chrome Side-Panel AI Study Tutor',
      zh: 'Pebble — Chrome 侧边栏 AI 学习助教',
    },
    tagline: {
      en: 'React 19 + TypeScript Chrome MV3 Side Panel & web tutor with BYOK multi-LLM inference, KaTeX, FSRS-4.5 flashcards, and a study pet.',
      zh: 'React 19 + TypeScript 双端编译 Chrome MV3 侧边栏助教：多模型 BYOK、KaTeX、FSRS-4.5 闪卡与学习宠物。',
    },
    summary: {
      en: 'Open-source study companion that turns webpages, YouTube captions, screenshots, or PDFs into active-recall sessions beside your reading. One React 19 + TypeScript codebase compiles to both a Chrome MV3 Side Panel extension (v2.3.0) and a standalone web workspace.',
      zh: '开源侧边栏学习助教，将网页、YouTube 字幕、截图或课件 PDF 即时转化为身旁的主动回忆练习。单一 React 19 + TypeScript 代码库同时编译为 Chrome MV3 插件（v2.3.0）与独立 Web 工作台。',
    },
    role: {
      en: 'Creator & Frontend / Extension Developer',
      zh: '作者与前端 / 插件开发者',
    },
    period: {
      en: '2026 · Open-Source Side Project',
      zh: '2026 年 · 开源个人项目',
    },
    stack: ['React 19', 'TypeScript', 'Chrome MV3', 'Tailwind v4', 'KaTeX', 'FSRS-4.5', 'Vite'],
    highlights: [
      {
        en: 'Dual-target Vite build outputs both a Chrome MV3 Side Panel (DOM extraction, YouTube captions, tab screenshots, Highlight-to-Ask) and web app.',
        zh: '双目标 Vite 构建同时产出 Chrome MV3 侧边栏（正文/YouTube 字幕提取、截屏识图、划词提问）与 Web 版。',
      },
      {
        en: 'Built a client-side BYOK layer (`aiClient.ts`) across 7 modes: Gemini & Claude (native PDF), OpenRouter, OpenAI, local Ollama, CLI bridge, and dev proxy.',
        zh: '纯本地 BYOK 推理层支持 7 种模式：Gemini/Claude 原生 PDF、OpenRouter、OpenAI、本地 Ollama 与 CLI 桥接。',
      },
      {
        en: 'Implemented Socratic vs. Direct tutoring, KaTeX math rendering, FSRS-4.5 spaced repetition (`fsrs.ts`), and unit-tested Anki MathJax TSV export.',
        zh: '实现苏格拉底启发式辅导、KaTeX 公式渲染、FSRS-4.5 间隔重复与带单元测试的 Anki MathJax 导出。',
      },
      {
        en: 'Added a 4-stage companion pet habitat (Seedling → Scholar), Pomodoro timer, daily missions, and study analytics charts.',
        zh: '集成四阶段进化学习宠物栖息地、番茄钟专注计时、每日任务与学习统计图表。',
      },
    ],
    metrics: [
      { value: '7 Modes', label: { en: 'BYOK + Local Ollama', zh: '云端与本地接入' } },
      { value: 'FSRS-4.5', label: { en: 'Spaced Repetition', zh: '间隔重复算法' } },
      { value: 'MV3 v2.3', label: { en: 'Chrome Side Panel', zh: 'Chrome 侧边栏' } },
      { value: '4 Stages', label: { en: 'Companion Pet', zh: '四阶段宠物养成' } },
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
          en: 'Pebble Chrome Side Panel interface displaying AI lecture summary, KaTeX math, and companion pet',
          zh: 'Pebble Chrome 侧边栏主界面：课程摘要、公式渲染与学习宠物',
        },
        caption: {
          en: 'Chrome Side Panel: summaries, quizzes, flashcards & Pebble companion',
          zh: 'Chrome 侧边栏：摘要、测验、闪卡与 Pebble 互动宠物',
        },
        width: 1280,
        height: 800,
      },
      {
        kind: 'image',
        src: '/projects/pebble/promo-banner.png',
        alt: {
          en: 'Pebble Personal AI Study Tutor promotional banner',
          zh: 'Pebble 个人 AI 学习助教宣传卡片',
        },
        caption: {
          en: 'Promotional artwork for Pebble AI Study Tutor',
          zh: 'Pebble 个人 AI 学习助教宣传卡片',
        },
        width: 440,
        height: 280,
      },
    ],
    coverIndex: 0,
    status: 'shipped',
  },

  /* ───────────────────────── Chapter 04: Electrium Mobility & Hardware Lab ───────────────────────── */
  {
    id: 'hardware-lab',
    chapter: '04',
    tabColor: '#8f6bff',
    shortTitle: {
      en: 'Hardware Lab',
      zh: '硬件实验室',
    },
    title: {
      en: 'Electrium Mobility & Hardware Lab',
      zh: 'Electrium Mobility 固件与硬件实验室',
    },
    tagline: {
      en: 'Firmware Subteam Lead (10 members) on Electrium Mobility’s Stealth Bike (VESC & ESP32/SSD1309 OLED), plus lab sensor & sorting builds.',
      zh: 'Electrium Mobility 10 人固件子团队负责人（Stealth Bike VESC 与 ESP32/SSD1309 OLED 验证），及智能分拣与传感器原型。',
    },
    summary: {
      en: 'Lead a 10-member firmware subteam at University of Waterloo’s Electrium Mobility for the Stealth Bike—a pedal-assist e-bike with a speed cap and brakes—coordinating prior-year code updates, VESC controller integration, and ESP32 + SSD1309 OLED bring-up. Also includes Mini Smart Factory sorting and multi-bus sensor lab prototypes.',
      zh: '在滑铁卢大学 Electrium Mobility 担任 Stealth Bike（带限速与刹车的踏频助力电单车）10 人固件子团队负责人，统筹往年代码升级、VESC 集成与 ESP32/SSD1309 OLED 测试验证；同时收录智能分拣方案与多总线传感器实验原型。',
    },
    role: {
      en: 'Firmware Subteam Lead (Electrium Mobility)',
      zh: 'Electrium Mobility 固件子团队负责人',
    },
    period: {
      en: 'Sep 2026 – Present',
      zh: '2026 年 9 月 – 至今',
    },
    stack: ['ESP32', 'ESP8266', 'Arduino', 'C++', 'VESC', 'U8g2 SSD1309', 'Software I²C', 'HuskyLens 2', 'MPU6050'],
    highlights: [
      {
        en: 'Lead a 10-member firmware subteam for Electrium Mobility’s Stealth Bike (pedal-assist e-bike with speed cap and brakes), coordinating prior-year updates and VESC integration.',
        zh: '带领 Electrium Mobility 10 人固件团队推进 Stealth Bike（踏频助力、限速与刹车）往年代码升级与 VESC 集成。',
      },
      {
        en: 'Wrote a repeatable test plan to validate a 128×64 SSD1309 OLED on ESP32 over software I²C (U8g2), debugging initialization and upload issues before integration.',
        zh: '制定 ESP32 经软件 I²C（U8g2）驱动 128×64 SSD1309 OLED 的可复现测试方案，解决初始化与烧录故障。',
      },
      {
        en: 'Designed a fail-safe 5-IR checkpoint sorting state machine for Mini Smart Factory (HuskyLens 2 ≥ 4/5 vote + 3 servos) routing uncertainty to an Unsure chute.',
        zh: '设计 Mini Smart Factory 5 路红外与 HuskyLens 2 多数投票分拣状态机，异常或不确定均安全落入兜底通道。',
      },
      {
        en: 'Prototyped a multi-bus ESP32 lab rig (`MPU6050CurlMonitor`) running SSD1306 OLED, MAX30105 optical pulse, and 50 Hz MPU6050 via dual hardware I²C + `SoftWire`.',
        zh: '搭建多总线 ESP32 实验台（`MPU6050CurlMonitor`），结合双硬件 I²C 与 `SoftWire` 驱动 OLED、心率与 50 Hz 惯导。',
      },
    ],
    metrics: [
      { value: '10-Member', label: { en: 'Firmware Subteam', zh: '固件子团队规模' } },
      { value: '128×64', label: { en: 'SSD1309 · SW I²C', zh: 'SSD1309 软 I²C' } },
      { value: 'VESC', label: { en: 'Controller Integration', zh: '电机控制器集成' } },
      { value: '5 IR + AI', label: { en: 'Fail-Safe Sorting Plan', zh: '失效安全分拣方案' } },
    ],
    links: [
      {
        kind: 'report',
        label: { en: 'Stealth Bike Brief (PDF)', zh: 'Stealth Bike 简报 (PDF)' },
        href: '/projects/hardware-lab/stealth-bike-report.pdf',
      },
      {
        kind: 'report',
        label: { en: 'Mini Factory Plan (PDF)', zh: '智能分拣方案 (PDF)' },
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
          en: 'Stealth Bike Firmware status brief on VESC controller and cadence sensor integration',
          zh: 'Stealth Bike 固件简报：VESC 控制器与踏频集成计划',
        },
        caption: {
          en: 'Electrium Mobility Stealth Bike — VESC & cadence firmware status brief',
          zh: 'Electrium Mobility Stealth Bike — VESC 与踏频固件进展简报',
        },
        width: 1200,
        height: 1553,
      },
      {
        kind: 'image',
        src: '/projects/hardware-lab/mini-smart-factory-diagram.jpg',
        alt: {
          en: 'Mini Smart Factory fail-safe conveyor layout with 5 IR sensors, HuskyLens 2, and 3 servos',
          zh: 'Mini Smart Factory 失效安全传送带布局图：5 路红外、AI 摄像头与 3 路舵机',
        },
        caption: {
          en: 'Mini Smart Factory — Fail-safe sorting architecture (Good / Damaged / Rotten / Unsure)',
          zh: 'Mini Smart Factory — 失效安全四级分拣硬件布局',
        },
        width: 1200,
        height: 1553,
      },
      {
        kind: 'image',
        src: '/projects/hardware-lab/mini-smart-factory-flow.jpg',
        alt: {
          en: 'Mini Smart Factory state machine flowchart with 5-frame vote and IR checkpoints',
          zh: 'Mini Smart Factory 状态机流程图与 5 帧投票逻辑',
        },
        caption: {
          en: 'Deterministic IR-checkpoint state machine without belt-slip timing guesses',
          zh: '确定性红外检查点状态机（无皮带打滑时间误差）',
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

  /* ───────────────────────── Chapter 05: Sealed Corridor (Under Construction) ───────────────────────── */
  {
    id: 'under-excavation',
    chapter: '05',
    tabColor: '#ff3355',
    shortTitle: {
      en: 'Sector 05',
      zh: '05 号封锁区',
    },
    title: {
      en: 'Sector 05 — Sealed Corridor (Under Construction)',
      zh: '05 号通道 — 封锁施工中',
    },
    tagline: {
      en: 'Sealed server-room corridor reserved for upcoming Computer Engineering, firmware, and software builds.',
      zh: '机房封锁通道已预留，等待即将上线的计算机工程、固件与软件新作。',
    },
    summary: {
      en: 'This server-room corridor is data-driven: adding one entry in `src/content/projects.ts` automatically mounts a new data-shard tab and powers on a new server-room bay. Check back soon, or transmit a note on the Signal Wall upstairs.',
      zh: '本机房通道采用数据驱动架构：只需在 `src/content/projects.ts` 新增一条配置，实验室终端便会自动挂载新章节并点亮一座机房展台。欢迎常回来看看，或在楼上信号留言墙发送信号。',
    },
    role: {
      en: 'Next Lab Deployment',
      zh: '下一项实验室部署',
    },
    period: {
      en: 'Under Construction',
      zh: '施工封锁中',
    },
    stack: ['Data-Driven Slot', 'Embedded Firmware', 'Full-Stack Systems', 'Cloudflare Edge'],
    highlights: [
      {
        en: 'Data-driven slot: one new entry in `src/content/projects.ts` mounts a new data-shard chapter and lights up a new server-room bay.',
        zh: '数据驱动槽位：在 `src/content/projects.ts` 新增一项即可自动挂载终端章节并点亮新机房展台。',
      },
      {
        en: 'Queued for deployment: Stealth Bike VESC + OLED hardware milestones, PostgreSQL adapters, and Computer Engineering lab builds.',
        zh: '待部署方向：Stealth Bike VESC 与 OLED 实车联调、PostgreSQL 扩展及更多计算机工程实验。',
      },
      {
        en: 'Hiring for a Winter 2027 SWE, Firmware, or Hardware Co-op? Access the Resume Locker or transmit a message at the Comms Terminal.',
        zh: '招聘 2027 年冬季 SWE、嵌入式固件或硬件 Co-op？欢迎访问简历档案柜或在通讯终端直接留言。',
      },
    ],
    metrics: [
      { value: 'Bay 05+', label: { en: 'Expandable Bay Slot', zh: '可扩展机房展位' } },
      { value: '1 File', label: { en: 'To Deploy New Bay', zh: '单文件即部署' } },
      { value: 'W2027', label: { en: 'Winter 2027 Co-op', zh: '2027 冬季 Co-op' } },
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
          en: 'Neon-noir holographic schematic for Sector 05 Sealed Corridor under construction',
          zh: '05 号机房封锁通道霓虹全息施工蓝图',
        },
        caption: {
          en: 'Sector 05 server-room expansion schematic — next lab bay coming online soon',
          zh: '05 号机房通道扩建蓝图 — 下一座实验室展台即将上线',
        },
        width: 1200,
        height: 675,
      },
    ],
    coverIndex: 0,
    status: 'under-excavation',
  },
]
