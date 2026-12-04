import type { LocalizedText } from '@/types/portfolio'

/** Board (v5) chrome only. Every fact about William comes from src/content; v4 chrome strings stay in ../strings. */
export const B = {
  pwr: { en: 'Power', zh: '电源' },
  pwrOn: { en: 'Power on the board', zh: '打开电路板电源' },
  bootSkip: { en: 'Any key skips the boot', zh: '按任意键跳过开机' },
  sound: { en: 'Sound', zh: '声音' },
  soundOn: { en: 'Sound on', zh: '开启声音' },
  soundOff: { en: 'Sound off', zh: '关闭声音' },
  boardLabel: { en: 'Circuit board: every component is a link', zh: '电路板：每个元件都是一个入口' },
  // components (silkscreen function name, tooltip)
  cMcu: { en: 'About', zh: '关于' },
  tMcu: { en: 'U1 · the main controller. Who I am and what I build.', zh: 'U1 · 主控芯片：我是谁、做什么。' },
  cMem: { en: 'Experience', zh: '经历' },
  tMem: { en: 'U2–U4 · memory, dated. Where I have worked and what I won.', zh: 'U2–U4 · 带日期的存储芯片：经历与奖项。' },
  cHdr: { en: 'Projects', zh: '项目' },
  tHdr: { en: 'J3 · expansion header. Plug in a project module.', zh: 'J3 · 扩展排针：插入项目模块。' },
  cIcs: { en: 'Skills', zh: '技能' },
  tIcs: { en: 'U5–U8 · one chip per skill group, each with a live demo.', zh: 'U5–U8 · 每组技能一颗芯片，带实时演示。' },
  cUsb: { en: 'Contact', zh: '联系' },
  tUsb: { en: 'J1 · USB-C. The fastest way to reach me.', zh: 'J1 · USB-C：最快的联系方式。' },
  cEeprom: { en: 'Resume', zh: '简历' },
  tEeprom: { en: 'U10 · EEPROM. Dump it: opens my resume (PDF).', zh: 'U10 · EEPROM：读出即打开我的简历（PDF）。' },
  eepromDump: { en: 'DUMP', zh: '读出' },
  tTp1: { en: 'TP1 · probe here for my GitHub.', zh: 'TP1 · 在这里探测我的 GitHub。' },
  tTp2: { en: 'TP2 · probe here for my LinkedIn.', zh: 'TP2 · 在这里探测我的 LinkedIn。' },
  cPort: { en: 'Lab link', zh: '实验室接口' },
  tPort: { en: 'J4 · drag the cable into the port to enter the 3D lab.', zh: 'J4 · 把线缆拖进接口，进入 3D 实验室。' },
  tPortPhone: { en: 'J4 · the lab link. The 3D tour needs a computer.', zh: 'J4 · 实验室接口：3D 参观需要电脑。' },
  dragHint: { en: 'Drag the plug into J4', zh: '把插头拖进 J4' },
  icShort: { en: 'LANG|TOOLS|DB|HW', zh: 'LANG|TOOLS|DB|HW' },
  newTab: { en: 'opens in a new tab', zh: '在新标签页打开' },
  // console
  conTitle: { en: 'Serial monitor · 115200', zh: '串口监视器 · 115200' },
  bootPg: { en: 'power good · 3V3 rail stable', zh: '电源正常 · 3V3 稳定' },
  bootClk: { en: 'clock 240 MHz · memory ok', zh: '时钟 240 MHz · 内存正常' },
  bootBus: { en: 'i2c0: devices at 0x3C 0x50 0x68', zh: 'i2c0：设备 0x3C 0x50 0x68' },
  bootMods: { en: 'expansion J3: {n} project modules found', zh: '扩展口 J3：发现 {n} 个项目模块' },
  bootHello: { en: "hello, I'm {name}", zh: '你好，我是 {name}' },
  bootSeek: { en: 'Seeking Winter 2027 co-op', zh: '寻找 Winter 2027 Co-op' },
  // scope
  scope: { en: 'Probe', zh: '探头' },
  scopeDemo: { en: 'Illustrative signal', zh: '示意信号' },
  phoneLab: { en: 'The 3D lab tour needs a computer.', zh: '3D 实验室参观需要用电脑打开。' },
  // sections
  kAbout: { en: 'U1 · MCU', zh: 'U1 · 主控' },
  kExp: { en: 'U2–U4 · Memory', zh: 'U2–U4 · 存储' },
  kProj: { en: 'J3 · Expansion', zh: 'J3 · 扩展' },
  kSkills: { en: 'U5–U8 · Logic', zh: 'U5–U8 · 逻辑' },
  kAwards: { en: 'Memory · dated', zh: '存储 · 日期' },
  kContact: { en: 'J1 · USB-C', zh: 'J1 · USB-C' },
  // cartridges
  slot: { en: 'Expansion slot J3', zh: '扩展槽 J3' },
  slotEmpty: { en: 'Drag a module here, or press Flash', zh: '把模块拖到这里，或按“烧录”' },
  flash: { en: 'Flash', zh: '烧录' },
  flashing: { en: 'Flashing', zh: '烧录中' },
  flashed: { en: 'Running', zh: '运行中' },
  modules: { en: 'Project modules', zh: '项目模块' },
  dragModule: { en: 'Drag into the slot or press Flash', zh: '拖进插槽或按“烧录”' },
  // skills
  socket: { en: 'Socket', zh: '插座' },
  powered: { en: 'powered', zh: '已通电' },
  oled: { en: 'OLED · 128×64', zh: 'OLED · 128×64' },
  selfTest: { en: 'Self-test', zh: '自检' },
} satisfies Record<string, LocalizedText>

export const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
