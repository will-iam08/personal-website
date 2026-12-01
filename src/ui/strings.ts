import type { LocalizedText } from '@/types/portfolio'

/** UI-only strings that have no `UIStringKey` (kept here so the shared contract stays untouched). */
export const X = {
  done: { en: 'Done', zh: '完成' },
  cancel: { en: 'Cancel', zh: '取消' },
  page: { en: 'Page {n} of {total}', zh: '第 {n} 页 / 共 {total} 页' },
  goDown: { en: 'Basement Map', zh: '地下室地图' },
  goUp: { en: 'Back Upstairs', zh: '回到一楼' },
  hotbarHint: { en: 'Keys 1–9 or scroll to select · click or E to use', zh: '按 1–9 或滚轮选择 · 点击或按 E 使用' },
  signLine: { en: 'Message line {n}', zh: '留言第 {n} 行' },
  signName: { en: 'Your name', zh: '你的名字' },
  noSigns: { en: 'No signs yet. Be the first!', zh: '还没有留言，来做第一个吧！' },
  download: { en: 'Download PDF', zh: '下载 PDF' },
  overviewTitle: { en: 'Overview & Character Stats', zh: '个人概览与技能栈' },
  highlights: { en: 'Highlights', zh: '项目亮点' },
  keyNumbers: { en: 'Key Numbers', zh: '关键数据' },
  techStack: { en: 'Tech Stack', zh: '技术栈' },
  links: { en: 'Links', zh: '链接' },
  stats: { en: 'Character Stats', zh: '角色属性' },
  skills: { en: 'Skills', zh: '技能' },
  shipped: { en: 'Status: Shipped', zh: '状态：已上线' },
  wip: { en: 'Status: In progress', zh: '状态：进行中' },
  find: { en: 'Find me', zh: '联系方式' },
  sendFailed: { en: 'Could not send. Email directly instead:', zh: '发送失败，请直接发邮件：' },
} satisfies Record<string, LocalizedText>

export type XKey = keyof typeof X
