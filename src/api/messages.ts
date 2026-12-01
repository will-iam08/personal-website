import type { LocalizedText } from '../types/portfolio'

const messages = {
  methodNotAllowed: { en: 'Method not allowed.', zh: '此请求方式不可用。' },
  unavailable: { en: 'Service temporarily unavailable.', zh: '服务暂时不可用。' },
  expectedJson: { en: 'Expected a JSON body.', zh: '请提交 JSON 格式的请求内容。' },
  expectedObject: { en: 'Expected a JSON object.', zh: '请提交 JSON 对象。' },
  tooLarge: { en: 'Request body is too large.', zh: '请求内容过长。' },
  rateLimited: { en: 'Too many submissions. Try again later.', zh: '提交次数过多，请稍后再试。' },
  invalidSign: {
    en: 'Enter an author (1–24 characters) and a sign message (1–80 characters).',
    zh: '请输入署名（1–24 个字符）和留言（1–80 个字符）。',
  },
  invalidContact: {
    en: 'Enter a name (1–80 characters), a valid email, and a message (1–2000 characters).',
    zh: '请输入姓名（1–80 个字符）、有效的电子邮箱和留言（1–2000 个字符）。',
  },
  statsUnavailable: { en: 'GitHub statistics temporarily unavailable.', zh: 'GitHub 统计暂时不可用。' },
  signUnconfirmed: { en: 'Could not confirm that your sign was posted.', zh: '暂时无法确认告示牌留言已发布。' },
  visitUnconfirmed: { en: 'Could not confirm that your visit was counted.', zh: '暂时无法确认本次访问已计入统计。' },
  contactUnconfirmed: { en: 'Could not confirm that your message was received.', zh: '暂时无法确认已收到你的留言。' },
} satisfies Record<string, LocalizedText>

export type ApiMessage = keyof typeof messages

export function apiMessage(key: ApiMessage, language?: string | null) {
  return messages[key][language?.toLowerCase().startsWith('zh') ? 'zh' : 'en']
}
