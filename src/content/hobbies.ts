/**
 * Lab Hobbies Corner & Activities content (v3.2).
 * OWNED BY NEON — featured movie uses original 64x96 procedural pixel fan art (no official poster or likeness).
 * Activity notes stay intentionally generic (no invented achievements) until the owner adds specifics.
 */
import type { Hobbies, LocalizedText } from '@/types/portfolio'

export const hobbies: Hobbies = {
  label: {
    en: 'Hobbies',
    zh: '兴趣爱好',
  },
  movies: [
    {
      title: 'Project Hail Mary',
      year: 2026,
      note: {
        en: 'A favorite for its relentless engineering problem-solving, grounded real-world science, and an unforgettable friendship forged under pressure.',
        zh: '最打动我的是它硬核的工程解题精神、扎实严谨的科学推演，以及绝境之中建立起来的动人友谊。',
      },
      poster: '/projects/hobbies/project-hail-mary.png',
    },
  ],
  activities: [
    {
      id: 'gym',
      label: { en: 'Gym', zh: '健身' },
      note: {
        en: 'Regular strength training at the gym—showing up with steady consistency, the same way I build software.',
        zh: '坚持在健身房做力量训练——保持稳定节奏与长期积累，就像打磨工程代码一样。',
      },
    },
    {
      id: 'hiking',
      label: { en: 'Hiking', zh: '爬山' },
      note: {
        en: 'Getting outside on trails and hills to recharge away from screens; some of the clearest thinking happens on the way up.',
        zh: '喜欢走上山径与步道，在远离屏幕的户外充电放空；很多清晰的灵感往往在登顶途中浮现。',
      },
    },
    {
      id: 'tennis',
      label: { en: 'Tennis', zh: '网球' },
      note: {
        en: 'On the school varsity tennis team since Grade 9. I love the pace, focus and back-and-forth rhythm—step up to the arcade cabinet for a quick rally against the lab AI.',
        zh: '从 9 年级起一直是学校网球校队成员。喜欢网球的速度感、专注与回合节奏——靠近街机台，和实验室 AI 来一局像素网球对战吧。',
      },
    },
  ],
}

export const movieCardStrings: Record<'badge' | 'fanArt' | 'cornerSign', LocalizedText> = {
  badge: {
    en: '2026 Favorite Film',
    zh: '2026 年度最爱电影',
  },
  fanArt: {
    en: 'Original pixel fan art',
    zh: '原创像素同人海报',
  },
  cornerSign: {
    en: 'HOBBIES // FILM',
    zh: '兴趣 · 电影',
  },
}
