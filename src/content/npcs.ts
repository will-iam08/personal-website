/**
 * Lab interior NPCs and dialogue lines (v3.3).
 * OWNED BY NEON — short, true EN/ZH lines pointing visitors to stations in W.Li Lab.
 */
import type { NpcDef } from '@/types/portfolio'

export const npcs: NpcDef[] = [
  {
    id: 'aria',
    name: 'ARIA',
    kind: 'drone',
    line: {
      en: 'Welcome to W.Li Lab! Pause near any station to inspect.',
      zh: '欢迎来到 W.Li 实验室！在任意展台前停一下就能查看。',
    },
  },
  {
    id: 'dr-volt',
    name: 'DR. VOLT',
    kind: 'human',
    line: {
      en: 'MotionTrack caught 90–100% of reps—check the bench scope!',
      zh: 'MotionTrack 测试识别率 90–100%——快看工作台示波器！',
    },
  },
  {
    id: 'courier-7',
    name: 'COURIER-7',
    kind: 'human',
    line: {
      en: 'Take the elevator to the server room—Sector 05 is still under construction.',
      zh: '乘电梯可去地下机房——05 号通道还在施工中。',
    },
  },
  {
    id: 'pong-bot',
    name: 'PONG-BOT',
    kind: 'bot',
    line: {
      en: 'Tennis rally? Step up to the arcade cabinet—I have not lost yet.',
      zh: '来打网球吗？站到街机台前——我还没输过。',
    },
  },
  {
    id: 'byte',
    name: 'BYTE',
    kind: 'dog',
    line: {
      en: 'Woof! (beep boop)',
      zh: '汪！（哔哔）',
    },
  },
]
