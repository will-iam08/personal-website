/**
 * Complete bilingual (EN / 中文) UI strings table.
 * OWNED BY NEON — covers every `UIStringKey` locked in `src/types/portfolio.ts`.
 */
import type { UIStrings } from '@/types/portfolio'

export const uiStrings: UIStrings = {
  'hud.openBook': {
    en: 'Open 目录',
    zh: '打开目录',
  },
  'hud.closeBook': {
    en: 'Close Book',
    zh: '合上书本',
  },
  'hud.resume': {
    en: 'Resume',
    zh: '简历',
  },
  'hud.view.first': {
    en: '1st View',
    zh: '第一人称',
  },
  'hud.view.third': {
    en: '3rd View',
    zh: '第三人称',
  },
  'hud.mute': {
    en: 'Mute',
    zh: '静音',
  },
  'hud.unmute': {
    en: 'Sound On',
    zh: '开启音效',
  },
  'hud.language': {
    en: 'EN / 中文',
    zh: '中文 / EN',
  },
  'book.contents': {
    en: 'Contents · 目录',
    zh: '目录 · Contents',
  },
  'book.prev': {
    en: 'Prev',
    zh: '上一页',
  },
  'book.next': {
    en: 'Next',
    zh: '下一页',
  },
  'book.visitBay': {
    en: 'Visit Basement Bay',
    zh: '前往地下室展台',
  },
  'prompt.interact': {
    en: 'Press E to {action}',
    zh: '按 E 键{action}',
  },
  'prompt.tapToInteract': {
    en: 'Tap to {action}',
    zh: '点击{action}',
  },
  'prompt.clickToLook': {
    en: 'Click world to look around · ESC for cursor',
    zh: '点击画面环顾四周 · 按 ESC 释放鼠标',
  },
  'station.lectern': {
    en: 'open the Lectern Book',
    zh: '翻阅讲台目录书',
  },
  'station.resumeChest': {
    en: 'open the Resume Chest',
    zh: '打开简历宝箱',
  },
  'station.signWall': {
    en: 'sign the Guestbook Wall',
    zh: '在留言告示牌留名',
  },
  'station.contactDesk': {
    en: 'open Raven Mail Desk',
    zh: '打开联系信箱台',
  },
  'station.trapdoor': {
    en: 'use the Basement Trapdoor',
    zh: '开关地下室活板门',
  },
  'station.bay': {
    en: 'inspect this Project Bay',
    zh: '查看该项目展台',
  },
  'station.tunnel': {
    en: 'inspect the Excavation Vault',
    zh: '查看扩建矿道',
  },
  'guestbook.title': {
    en: 'Guestbook Sign Wall',
    zh: '访客留言告示牌墙',
  },
  'guestbook.name': {
    en: 'Your Name (max 24 chars)',
    zh: '你的名字（最多 24 字）',
  },
  'guestbook.message': {
    en: 'Carve a short note on an oak sign (max 80 chars)',
    zh: '在橡木告示牌刻下一句话（最多 80 字）',
  },
  'guestbook.submit': {
    en: 'Place Oak Sign',
    zh: '挂上告示牌',
  },
  'guestbook.offline': {
    en: 'Offline preview mode — showing local starter signs.',
    zh: '离线预览模式 — 当前展示本地预置告示牌留言。',
  },
  'contact.title': {
    en: 'Raven Mail Desk',
    zh: '联系信箱台',
  },
  'contact.name': {
    en: 'Your Name',
    zh: '你的称呼',
  },
  'contact.email': {
    en: 'Email Address',
    zh: '电子邮箱',
  },
  'contact.message': {
    en: 'Message (co-op role, engineering chat, or hello)',
    zh: '留言内容（Co-op 岗位、技术交流或打个招呼）',
  },
  'contact.submit': {
    en: 'Send Message',
    zh: '发送消息',
  },
  'contact.sent': {
    en: 'Message received! William will get back to you soon.',
    zh: '消息已送达！William 会尽快与你联系。',
  },
  'contact.error': {
    en: 'Unable to deliver right now — please reach out via email or LinkedIn.',
    zh: '暂时无法发送，请改用邮箱或 LinkedIn 联系。',
  },
  'stats.visitors': {
    en: 'Adventurers',
    zh: '来访冒险家',
  },
  'stats.stars': {
    en: 'GitHub Stars',
    zh: 'GitHub 星标',
  },
  'loading': {
    en: 'Building Deepslate Fortress...',
    zh: '正在构建深板岩要塞小屋...',
  },
  'controls.desktop': {
    en: 'WASD Move · Mouse Look · E / Click Interact · Open 目录 Anytime',
    zh: 'WASD 移动 · 鼠标视角 · E / 点击交互 · 顶部随时打开目录',
  },
  'controls.mobile': {
    en: 'Joystick to Walk · Drag to Look · Tap Stations or Open 目录',
    zh: '摇杆移动 · 拖动画面转向 · 点击展台或顶部目录直达',
  },
}
