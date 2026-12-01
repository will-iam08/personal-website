/**
 * Pre-wrapped 3-line holographic sign copy for v3.3 lab stations & server-room bays.
 * OWNED BY NEON — every line fits <= 15 Latin chars / <= 8 CJK chars for crisp pixel displays.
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
    en: ['LAB TERMINAL', 'Data Shards', '[E] OPEN'],
    zh: ['实验室终端', '作品集目录', '[E] 打开'],
  },
  'resume-chest': {
    en: ['RESUME LOCKER', 'PDF & Links', '[E] ACCESS'],
    zh: ['简历档案柜', 'PDF 与外链', '[E] 查看'],
  },
  'sign-wall': {
    en: ['SIGNAL WALL', 'Visitor Log', '[E] TRANSMIT'],
    zh: ['信号留言墙', '访客信号板', '[E] 发送'],
  },
  'contact-desk': {
    en: ['COMMS TERMINAL', 'Direct Uplink', '[E] MESSAGE'],
    zh: ['通讯终端', '直连信箱', '[E] 留言'],
  },
  trapdoor: {
    en: ['LAB ELEVATOR', 'Server Room', 'BAYS 01-05 ↓'],
    zh: ['实验室电梯', '地下机房展区', '01-05 号 ↓'],
  },
  tunnel: {
    en: ['SECTOR 05', 'SEALED', 'CONSTRUCTION'],
    zh: ['05 号通道', '封锁施工中', '敬请期待'],
  },
  hobbies: {
    en: ['HOBBIES', 'Favorite Film', '[E] VIEW'],
    zh: ['兴趣 · 电影', '最爱影片', '[E] 查看'],
  },
  'project-screen': {
    en: ['PROJECT SCREEN', 'Live Showcase', '[E] NEXT'],
    zh: ['项目主屏幕', '作品轮播', '[E] 切换'],
  },
  skills: {
    en: ['HOLO SKILLS', 'Tech Stack', '[E] INSPECT'],
    zh: ['全息技能台', '核心技术栈', '[E] 查看'],
  },
  gym: {
    en: ['GYM CORNER', 'Strength Log', '[E] VIEW'],
    zh: ['健身角', '力量训练', '[E] 查看'],
  },
  hiking: {
    en: ['HIKING TRAIL', 'Mountain Log', '[E] VIEW'],
    zh: ['徒步爬山', '山径记录', '[E] 查看'],
  },
  tennis: {
    en: ['TENNIS ARCADE', 'Lab AI Rally', '[E] PLAY'],
    zh: ['网球街机', '对战实验室AI', '[E] 开玩'],
  },
  bench: {
    en: ['TECH BENCH', 'ESP32 · Scope', '[E] INSPECT'],
    zh: ['电子工作台', 'ESP32 · 示波器', '[E] 查看'],
  },
  awards: {
    en: ['AWARDS LOUNGE', '2026 Honors', '[E] VIEW'],
    zh: ['荣誉展示角', '奖学金与奖项', '[E] 查看'],
  },
  exit: {
    en: ['EXIT DOOR', 'To Rooftop', 'WALK OUT ▸'],
    zh: ['出口 ▸ 屋顶', '返回天台', '穿过离开 ▸'],
  },
}

export const baySigns: Record<string, SignLines> = {
  'motion-track': {
    en: ['BAY 01', 'MotionTrack', 'ESP32 · React'],
    zh: ['01 号机房展台', '康复穿戴系统', 'ESP32 · React'],
  },
  'internship-notebook': {
    en: ['BAY 02', 'Intern Notes', 'PWA · Java'],
    zh: ['02 号机房展台', '实习手账', 'PWA · Java'],
  },
  pebble: {
    en: ['BAY 03', 'Pebble AI', 'Chrome MV3'],
    zh: ['03 号机房展台', 'Pebble 助教', 'Chrome 侧边栏'],
  },
  'hardware-lab': {
    en: ['BAY 04', 'Hardware Lab', 'VESC · OLED'],
    zh: ['04 号机房展台', '硬件实验室', 'VESC · OLED'],
  },
  'under-excavation': {
    en: ['SECTOR 05', 'Sealed Bay', 'UNDER CONST.'],
    zh: ['05 号通道', '封锁展区', '施工中...'],
  },
}
