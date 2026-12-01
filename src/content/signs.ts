/**
 * Pre-wrapped 3-line oak-sign copy for 3D world stations & project bays (v2).
 * OWNED BY NEON — every line fits <= 15 Latin chars / <= 8 CJK chars so black pixel
 * text stays legible on 3D oak signs from ~3 blocks away.
 */
import type { StationId } from '@/types/portfolio'

export interface SignLines {
  en: [string, string, string]
  zh: [string, string, string]
}

export const stationSigns: Record<
  Exclude<StationId, `bay:${string}`>,
  SignLines
> = {
  lectern: {
    en: ['LECTERN BOOK', 'Contents · 目录', '[Press E]'],
    zh: ['讲台目录书', '作品集总览', '[按 E 翻阅]'],
  },
  'resume-chest': {
    en: ['RESUME CHEST', 'PDF & Links', '[Press E]'],
    zh: ['简历宝箱', 'PDF 与外链', '[按 E 打开]'],
  },
  'sign-wall': {
    en: ['GUESTBOOK', 'Oak Sign Wall', '[Press E]'],
    zh: ['访客留言墙', '橡木告示牌', '[按 E 留名]'],
  },
  'contact-desk': {
    en: ['CONTACT DESK', 'Send a Note', '[Press E]'],
    zh: ['联系信箱台', '发送消息', '[按 E 联系]'],
  },
  trapdoor: {
    en: ['BASEMENT', 'Project Bays', '01 – 05 ↓'],
    zh: ['地下实验室', '项目展台', '01 – 05 ↓'],
  },
  tunnel: {
    en: ['VAULT 05', 'Under', 'Excavation'],
    zh: ['05 号矿道', '地下扩建中', '敬请期待'],
  },
}

export const baySigns: Record<string, SignLines> = {
  'motion-track': {
    en: ['BAY 01', 'MotionTrack', 'ESP32 · React'],
    zh: ['01 号展台', '康复穿戴系统', 'ESP32 · React'],
  },
  'internship-notebook': {
    en: ['BAY 02', 'Intern Notes', 'PWA · Java'],
    zh: ['02 号展台', '实习手账', 'PWA · Java'],
  },
  pebble: {
    en: ['BAY 03', 'Pebble AI', 'Chrome MV3'],
    zh: ['03 号展台', 'Pebble 助教', 'Chrome 侧边栏'],
  },
  'hardware-lab': {
    en: ['BAY 04', 'Hardware Lab', 'VESC · OLED'],
    zh: ['04 号展台', '硬件实验室', 'VESC · OLED'],
  },
  'under-excavation': {
    en: ['BAY 05', 'Excavation', 'More Soon...'],
    zh: ['05 号矿道', '地下扩建中', '敬请期待...'],
  },
}
