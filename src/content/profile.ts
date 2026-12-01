/**
 * Owner profile & Chapter 00 ("Overview & Character Stats") content.
 * OWNED BY NEON — sourced from William Li's technical resume (no phone number in public source).
 */
import type { Profile } from '@/types/portfolio'

export const profile: Profile = {
  name: {
    en: 'William Li',
    zh: '李南东',
  },
  school: {
    en: 'University of Waterloo',
    zh: '滑铁卢大学',
  },
  program: {
    en: 'Bachelor of Applied Science in Computer Engineering, Co-op (Sep 2026 – Apr 2031 expected)',
    zh: '计算机工程应用科学学士（Co-op，2026 年 9 月 – 2031 年 4 月预计）',
  },
  headline: {
    en: 'Computer Engineering (Co-op) · Seeking SWE, Firmware & Hardware Co-op',
    zh: '计算机工程（Co-op）· 寻找软件工程、固件与硬件 Co-op 实习机会',
  },
  bio: {
    en: "Computer Engineering Co-op student at the University of Waterloo (President's Scholarship of Distinction 2026; AP Scholar with Distinction 2026). I build reliable end-to-end systems—from ESP32 wearable firmware and Electrium Mobility e-bike VESC/OLED bring-up to offline-capable PWAs, Supabase/PostgreSQL cloud sync, and dependency-free Java REST APIs backed by automated test suites.",
    zh: '滑铁卢大学计算机工程（Co-op）在读，获 2026 年滑铁卢大学校长荣誉奖学金（President’s Scholarship of Distinction）及 AP 杰出学者奖（AP Scholar with Distinction）。专注可靠的全栈与嵌入式工程实践：涵盖 ESP32 穿戴固件、Electrium Mobility 电助力车固件子团队带领与 VESC/OLED 联调，以及离线优先 PWA、Supabase/PostgreSQL 云同步与零依赖 Java REST API。',
  },
  location: {
    en: 'Waterloo, Ontario, Canada',
    zh: '加拿大安大略省滑铁卢',
  },
  githubUser: 'will-iam08',
  githubUrl: 'https://github.com/will-iam08',
  linkedinUrl: 'https://www.linkedin.com/in/williamli316',
  email: 'w624li@uwaterloo.ca',
  resumePdf: '/projects/resume/William_Li_Resume.pdf',
  skills: [
    {
      label: { en: 'Languages', zh: '编程语言' },
      items: ['Java', 'JavaScript', 'C++', 'Python'],
    },
    {
      label: { en: 'Frameworks and Tools', zh: '框架与工具' },
      items: ['React', 'Node.js', 'Express', 'PWAs', 'REST APIs', 'Git', 'GitHub Actions', 'Playwright'],
    },
    {
      label: { en: 'Databases', zh: '数据库' },
      items: ['PostgreSQL', 'Supabase', 'SQLite'],
    },
    {
      label: { en: 'Hardware and Design', zh: '硬件与设计' },
      items: ['ESP32', 'ESP8266', 'Arduino', 'MPU6050', 'I2C', 'Soldering', 'Fusion 360', 'AutoCAD', 'Adobe Illustrator'],
    },
  ],
  stats: [
    {
      value: '320+ / 120+',
      label: { en: 'Unit & Playwright E2E Tests', zh: '单元与 Playwright E2E 测试' },
    },
    {
      value: '10-Member',
      label: { en: 'Firmware Subteam Lead', zh: '固件子团队负责人' },
    },
    {
      value: '90–100%',
      label: { en: 'Wearable Rep Detection', zh: '穿戴设备动作识别率' },
    },
    {
      value: '400+',
      label: { en: 'Math Competition Participants', zh: '组织数学竞赛参赛人数' },
    },
  ],
}
