/**
 * Short neon-terminal status lines (v3).
 * OWNED BY NEON — resume/repo-backed, <= 28 chars EN (title screen no longer renders splashes).
 */
import type { LocalizedText } from '@/types/portfolio'

export const splashes: LocalizedText[] = [
  { en: '> 320+ unit tests: PASS', zh: '> 320+ 单元测试：通过' },
  { en: '> 120+ E2E specs: PASS', zh: '> 120+ 端到端测试：通过' },
  { en: '> ble_telemetry: ONLINE', zh: '> 蓝牙遥测链路：在线' },
  { en: '> firmware_lead: 10 devs', zh: '> 固件子团队：10 人' },
  { en: '> pwa_mode: OFFLINE_OK', zh: '> PWA 离线模式：就绪' },
  { en: '> rep_detect: 90-100%', zh: '> 动作识别率：90-100%' },
  { en: '> runtime_deps: 0', zh: '> 前端运行时依赖：0' },
  { en: '> sw_i2c_oled: VERIFIED', zh: '> 软 I2C OLED：验证通过' },
]
