import { useEffect, useState } from 'react'
import { useAppStore } from '@/state'
import { quality, TIERS, type QualityPref } from '@/world/quality'
import { play } from './hooks'

const ORDER: QualityPref[] = ['auto', 'low', 'high']
const NAMES: Record<QualityPref, { en: string; zh: string }> = {
  auto: { en: 'Auto', zh: '自动' },
  low: { en: 'Low', zh: '低' },
  high: { en: 'High', zh: '高' },
}
const TIER_ZH: Record<string, string> = { low: '低', medium: '中', high: '高', ultra: '超高' }

/** Graphics quality toggle (Auto / Low / High). Auto shows the tier it is running at. Fallback for machines the auto-scaler misjudges. */
export function QualityButton({ className }: { className: string }) {
  const locale = useAppStore((s) => s.locale)
  const [, force] = useState(0)
  useEffect(() => quality.subscribe(() => force((n) => n + 1)), [])
  const pref = quality.pref
  const tier = TIERS[quality.tier].name
  const zh = locale === 'zh'
  const label = `${zh ? '画质' : 'Quality'}: ${NAMES[pref][zh ? 'zh' : 'en']}${pref === 'auto' ? ` (${zh ? TIER_ZH[tier] : tier})` : ''}`
  return (
    <button
      className={className}
      data-testid="quality-toggle"
      title={zh ? '画质：自动 / 低 / 高（卡顿时选“低”）' : 'Graphics quality: Auto / Low / High (pick Low if it stutters)'}
      onClick={() => {
        play('click')
        quality.setPref(ORDER[(ORDER.indexOf(pref) + 1) % ORDER.length])
      }}
    >
      {label}
    </button>
  )
}
