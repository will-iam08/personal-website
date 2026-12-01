/**
 * Complete bilingual (EN / 中文) UI strings table.
 * OWNED BY NEON — covers every `UIStringKey` locked in `src/types/portfolio.ts` (v2).
 * Station strings double as short 3D oak-sign labels (fit 1–3 short lines) and HUD tooltips.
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
    en: '{action} · Press E',
    zh: '{action} · 按 E 交互',
  },
  'prompt.tapToInteract': {
    en: '{action} · Tap',
    zh: '{action} · 点击交互',
  },
  'prompt.clickToLook': {
    en: 'Click world to look around · ESC for cursor',
    zh: '点击画面环顾四周 · 按 ESC 释放鼠标',
  },
  'station.lectern': {
    en: 'Lectern · 目录',
    zh: '讲台 · 目录书',
  },
  'station.resumeChest': {
    en: 'Resume Chest',
    zh: '简历宝箱',
  },
  'station.signWall': {
    en: 'Guestbook Wall',
    zh: '留言告示牌墙',
  },
  'station.contactDesk': {
    en: 'Contact Desk',
    zh: '联系信箱台',
  },
  'station.trapdoor': {
    en: 'Basement Stairs',
    zh: '地下室楼梯',
  },
  'station.bay': {
    en: 'Project Bay',
    zh: '项目展台',
  },
  'station.tunnel': {
    en: 'Vault 05 Tunnel',
    zh: '05 号扩建矿道',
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
    en: 'Contact Desk',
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
    en: 'Visitors',
    zh: '访客数',
  },
  'stats.stars': {
    en: 'GitHub Stars',
    zh: 'GitHub 星标',
  },
  'loading': {
    en: 'Generating world...',
    zh: '正在生成世界...',
  },
  'controls.desktop': {
    en: 'WASD Move · Mouse Look · 1–9 Hotbar · E Interact',
    zh: 'WASD 移动 · 鼠标视角 · 1–9 快捷栏 · E 交互',
  },
  'controls.mobile': {
    en: 'Joystick Move · Drag Look · Tap Hotbar or Stations',
    zh: '摇杆移动 · 拖动转向 · 点击快捷栏或展台',
  },
  'title.play': {
    en: 'Explore the World',
    zh: '进入世界',
  },
  'title.book': {
    en: 'Recruiter Quick View (目录)',
    zh: '招聘官速览（目录书）',
  },
  'title.subtitle': {
    en: 'Computer Engineering · University of Waterloo',
    zh: '计算机工程 · 滑铁卢大学',
  },
  'menu.backToTitle': {
    en: 'Back to Title Screen',
    zh: '返回标题画面',
  },
}
