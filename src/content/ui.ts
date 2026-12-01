/**
 * Complete bilingual (EN / 中文) UI strings table (v3 Neon Noir Lab).
 * OWNED BY NEON — covers every `UIStringKey` locked in `src/types/portfolio.ts`.
 * Strictly uses lab terminology (never cabin, workshop, chest, or 工坊).
 */
import type { UIStrings } from '@/types/portfolio'

export const uiStrings: UIStrings = {
  'hud.openBook': {
    en: 'Open 目录',
    zh: '打开目录',
  },
  'hud.closeBook': {
    en: 'Close Shard',
    zh: '关闭目录',
  },
  'hud.resume': {
    en: 'Resume',
    zh: '简历',
  },
  'hud.view.first': {
    en: '1st Person',
    zh: '第一人称',
  },
  'hud.view.third': {
    en: '3rd Person',
    zh: '第三人称',
  },
  'hud.mute': {
    en: 'Mute',
    zh: '静音',
  },
  'hud.unmute': {
    en: 'Audio On',
    zh: '开启音效',
  },
  'hud.language': {
    en: 'EN / 中文',
    zh: '中文 / EN',
  },
  'book.contents': {
    en: '00 // CONTENTS',
    zh: '00 // 目录',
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
    en: 'Jump to Server Bay',
    zh: '前往机房展台',
  },
  'prompt.interact': {
    en: '[E] {action}',
    zh: '[E] {action}',
  },
  'prompt.tapToInteract': {
    en: '[TAP] {action}',
    zh: '[点击] {action}',
  },
  'prompt.clickToLook': {
    en: '←↑↓→ or drag to look · WASD to move',
    zh: '←↑↓→ 或拖动画面环顾 · WASD 移动',
  },
  'station.lectern': {
    en: 'Lab Terminal',
    zh: '实验室终端',
  },
  'station.resumeChest': {
    en: 'Resume Locker',
    zh: '简历档案柜',
  },
  'station.signWall': {
    en: 'Signal Wall',
    zh: '信号留言墙',
  },
  'station.contactDesk': {
    en: 'Comms Terminal',
    zh: '通讯终端',
  },
  'station.trapdoor': {
    en: 'Lab Elevator',
    zh: '实验室电梯',
  },
  'station.bay': {
    en: 'Server-Room Bay',
    zh: '机房展台',
  },
  'station.tunnel': {
    en: 'Sealed Corridor',
    zh: '封锁通道',
  },
  'guestbook.title': {
    en: 'LEAVE A SIGNAL',
    zh: '发送访客信号',
  },
  'guestbook.name': {
    en: 'Callsign / Name (max 24 chars)',
    zh: '代号 / 名字（最多 24 字）',
  },
  'guestbook.message': {
    en: 'Transmit a short signal (max 80 chars)',
    zh: '输入一条短信号（最多 80 字）',
  },
  'guestbook.submit': {
    en: 'TRANSMIT',
    zh: '发送信号',
  },
  'guestbook.offline': {
    en: 'Offline cache active — displaying local starter signals.',
    zh: '离线缓存模式 — 当前展示本地预置访客信号。',
  },
  'contact.title': {
    en: 'COMMS TERMINAL',
    zh: '通讯终端',
  },
  'contact.name': {
    en: 'Your Name',
    zh: '你的称呼',
  },
  'contact.email': {
    en: 'Return Email',
    zh: '联系邮箱',
  },
  'contact.message': {
    en: 'Message (co-op role, engineering chat, or hello)',
    zh: '留言内容（Co-op 岗位、技术交流或打个招呼）',
  },
  'contact.submit': {
    en: 'TRANSMIT MESSAGE',
    zh: '发送消息',
  },
  'contact.sent': {
    en: 'Transmission confirmed! William will reply soon.',
    zh: '信号已送达！William 会尽快回复。',
  },
  'contact.error': {
    en: 'Uplink unavailable — please reach out via email or LinkedIn.',
    zh: '暂时无法连接，请改用邮箱或 LinkedIn 联系。',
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
    en: 'Loading lab.map...',
    zh: '正在加载实验室地图...',
  },
  'controls.desktop': {
    en: 'WASD move · Shift sprint · ←↑↓→ / drag look · E inspect',
    zh: 'WASD 移动 · Shift 冲刺 · ←↑↓→ / 拖动视角 · E 查看',
  },
  'controls.mobile': {
    en: 'Joystick Move · Drag Look · Tap Hotbar or Terminals',
    zh: '摇杆移动 · 拖动转向 · 点击快捷栏或终端',
  },
  'title.play': {
    en: 'ENTER THE LAB',
    zh: '进入实验室',
  },
  'title.book': {
    en: 'RECRUITER MODE',
    zh: '招聘官速览',
  },
  'title.subtitle': {
    en: 'computer_engineering @ uwaterloo // firmware · full-stack',
    zh: '滑铁卢大学 · 计算机工程 // 固件 · 全栈',
  },
  'menu.backToTitle': {
    en: 'BACK TO TITLE',
    zh: '返回标题',
  },
}
