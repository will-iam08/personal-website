/**
 * Owner profile & Chapter 00 ("Overview & Character Stats") content.
 * OWNED BY NEON — edit placeholders below to customize personal links & resume.
 */
import type { Profile } from '@/types/portfolio'

/* ── Quick 1-line owner placeholders (replace anytime) ───────────────────── */
const OWNER_CHINESE_NAME = '李同学（William Li）' // TODO: replace with your Chinese name
const OWNER_LINKEDIN_URL = 'https://www.linkedin.com/in/william-li-placeholder' // TODO: replace with your LinkedIn URL
const OWNER_EMAIL = 'william.li@example.com' // TODO: replace with your email address
const OWNER_RESUME_PDF = '/projects/resume/William_Li_Resume.pdf' // TODO: drop your final PDF into public/projects/resume/
/* ────────────────────────────────────────────────────────────────────────── */

export const profile: Profile = {
  name: {
    en: 'William Li',
    zh: OWNER_CHINESE_NAME,
  },
  school: {
    en: 'University of Waterloo',
    zh: '滑铁卢大学（University of Waterloo）',
  },
  program: {
    en: 'Electrical & Computer Engineering (ECE)',
    zh: '电子与计算机工程（ECE）',
  },
  headline: {
    en: 'SWE & Embedded Systems Builder · Seeking Co-op Opportunities',
    zh: '全栈软件与嵌入式系统工程师 · 寻找 Co-op 实习机会',
  },
  bio: {
    en: 'Electrical & Computer Engineering student at the University of Waterloo who builds end-to-end systems from bare-metal ESP32 firmware and sensor PCBs to offline-first web apps, iOS BLE companions, and browser AI tools. I care about deterministic engineering, verifiable test coverage, and crisp user experiences.',
    zh: '滑铁卢大学 ECE 在读，专注端到端软硬件全栈工程——从 ESP32 裸机固件、传感器电路与状态机控制，到零依赖离线 PWA、iOS 蓝牙伴侣应用及浏览器 AI 学习助教。崇尚可验证的测试覆盖、可靠降级架构与流畅直观的交互体验。',
  },
  location: {
    en: 'Waterloo, ON · Canada',
    zh: '加拿大安大略省 · 滑铁卢',
  },
  githubUser: 'will-iam08',
  githubUrl: 'https://github.com/will-iam08',
  linkedinUrl: OWNER_LINKEDIN_URL,
  email: OWNER_EMAIL,
  resumePdf: OWNER_RESUME_PDF,
  skills: [
    {
      label: { en: 'Embedded & Hardware', zh: '嵌入式与硬件' },
      items: ['ESP32 / ESP8266', 'C / C++17', 'MPU6050 IMU', 'BLE GATT', 'I²C / SoftWire', 'SSD1306 / SSD1309 OLED', 'VESC FOC', 'HuskyLens 2'],
    },
    {
      label: { en: 'Frontend & Mobile', zh: '前端与移动端' },
      items: ['TypeScript', 'React 19', 'SwiftUI (iOS)', 'Tailwind CSS', 'Three.js / R3F', 'Chrome & Firefox MV3', 'Offline PWA / Service Worker'],
    },
    {
      label: { en: 'Backend & Edge', zh: '后端与边缘计算' },
      items: ['Node.js / Express 5', 'Java 21', 'SQLite / Turso libSQL', 'Cloudflare Workers & D1', 'Supabase RLS', 'REST APIs'],
    },
    {
      label: { en: 'Testing & Delivery', zh: '测试与工程交付' },
      items: ['Playwright E2E', 'Node Test Runner', 'C++ Host Simulations', 'GitHub Actions CI/CD', 'Vite', 'Fusion CAD'],
    },
  ],
  stats: [
    {
      value: '4',
      label: { en: 'End-to-End Shipped Builds', zh: '完整落地项目集群' },
    },
    {
      value: '220+',
      label: { en: 'Automated Tests Passing', zh: '自动化测试用例' },
    },
    {
      value: '0 Deps',
      label: { en: 'Live PWA Runtime Footprint', zh: '线上 PWA 零运行时依赖' },
    },
    {
      value: 'HW → Cloud',
      label: { en: 'Firmware, iOS, Web & Edge', zh: '固件·移动端·前端·云全栈' },
    },
  ],
}
