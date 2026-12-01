/**
 * Owner profile & Chapter 00 ("Overview") content (v3 Neon Noir Lab).
 * OWNED BY NEON — sourced from William Li's technical resume.
 * No phone number in public source; Chinese name stays hidden in the easter egg only.
 */
import type { Profile } from '@/types/portfolio'

export const profile: Profile = {
  name: {
    en: 'William Li',
    zh: 'William Li',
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
    en: 'Computer Engineering (Co-op) · Seeking a Winter 2027 SWE, Firmware or Hardware Co-op',
    zh: '计算机工程（Co-op）· 寻找 2027 年冬季（Winter 2027）软件、固件或硬件 Co-op 实习'
  },
  bio: {
    en: "Computer Engineering Co-op student at the University of Waterloo (President's Scholarship of Distinction 2026; AP Scholar with Distinction 2026; key member of a team that placed 3rd of 300+ at Raider Nationals 2023). I build end-to-end systems—from ESP32 wearable firmware and e-bike VESC/OLED bring-up to offline PWAs, Supabase/PostgreSQL sync, and dependency-free Java REST APIs.",
    zh: '滑铁卢大学计算机工程（Co-op）在读，获 2026 年滑铁卢大学校长荣誉奖学金与 AP 杰出学者奖，并作为核心队员随队在 Raider Nationals 2023 全国赛 300+ 支队伍中获得第 3 名。专注端到端软硬件工程：涵盖 ESP32 穿戴固件、电助力车 VESC/OLED 联调、离线优先 PWA、Supabase/PostgreSQL 云同步与零依赖 Java REST API。',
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
    {
      value: '3rd / 300+',
      label: { en: 'Raider Nationals 2023 · Key Team Member', zh: 'Raider Nationals 2023 全国赛 · 核心队员' },
    },
  ],
}
