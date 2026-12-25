// How the monitor's settings are arranged for people: names, order, grouping.
export const pages = {
  home: { name: "常用" },
  picture: {
    name: "画面",
    tabs: { basic: "基础", color: "色彩校准", enhance: "HDR 与增强" },
  },
  esports: {
    name: "电竞",
    tabs: { performance: "响应与画面", assist: "视觉辅助", sync: "游戏联动" },
  },
  display: { name: "显示与声音" },
  lighting: { name: "灯效", needs: "lighting" },
  care: { name: "面板护理", needs: "care" },
  scenes: { name: "场景", tabs: { saved: "我的场景", history: "快照与历史" } },
  automation: { name: "自动化" },
  settings: {
    name: "设置",
    tabs: { app: "应用", usage: "使用记录", device: "设备" },
  },
};

export const icons = {
  home: '<path d="M4 15a8 8 0 1 1 16 0"/><path d="m12 15 4-5"/><path d="M4 19h16"/>',
  picture:
    '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16Z" fill="currentColor"/>',
  esports:
    '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  display:
    '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  lighting:
    '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z"/>',
  care: '<path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.500 7-10V6Z"/>',
  scenes:
    '<rect x="7" y="3" width="14" height="10" rx="1.5"/><path d="M17 17H5a2 2 0 0 1-2-2V8"/>',
  automation: '<circle cx="12" cy="13" r="8"/><path d="M12 8v5l3 2M9 2h6"/>',
  settings:
    '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>',
  undo: '<path d="M8 5 4 9l4 4"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m16 16 5 5"/>',
  panel:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M13 12h5v5h-5z"/>',
};
export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;

export function tabOf(key, page) {
  if (page === "picture") {
    if (/HDR|DCR|DCB|LocalDimming/.test(key)) return "enhance";
    if (
      /ColorTemperature|VideoGain|Saturation|Hue|BlackLevel|ColorGamut/.test(
        key,
      )
    )
      return "color";
    return "basic";
  }
  if (page === "esports")
    return /DialPoint|FrameCounter|SharpShooter|Assist|SpotLight|NightSight|ClearSight|LifeGlow|AutoVision/.test(
      key,
    )
      ? "assist"
      : "performance";
  if (page === "advanced") return "device";
  return "";
}
export function groupOf({ key, page }) {
  if (/Saturation/.test(key)) return "六轴饱和度";
  if (/Hue/.test(key)) return "六轴色相";
  if (/BlackLevel/.test(key)) return "黑电平";
  if (/VideoGain/.test(key)) return "RGB 增益";
  if (/ColorTemperature|ColorGamut/.test(key)) return "色温与色域";
  if (/^Foreground/.test(key)) return "前景色通道";
  if (/^Background/.test(key)) return "背景色通道";
  if (page === "care")
    return /Refresh|Warning/.test(key) ? "像素刷新" : "日常保护";
  if (page === "display")
    return /USB|Daisy/.test(key) ? "USB" : /Audio/.test(key) ? "声音" : "信号";
  if (page === "esports" && tabOf(key, page) === "performance")
    return /Shadow|GameColor|CleanVision/.test(key) ? "看得更清楚" : "响应";
  if (page === "advanced")
    return /Clock|Position|Phase/.test(key) ? "VGA 信号" : "显示器系统";
  return "";
}
export const notes = {
  Gamma: "中间调的明暗",
  LowBlueMode: "长时间阅读时更舒适",
  OverDrive: "过高可能出现拖影反色",
  LowInputLag: "跳过部分画面处理",
  ShadowControl: "提亮暗处，不影响亮部",
  HDRMode: "显示器自身的处理方式，与 Windows HDR 分开",
  OP_DC_DisplayApplication: "切换后会同时改变多项画面设置",
  OP_60_InputSource: "切换后画面会转到对应接口",
  DCR: "随画面内容自动调整背光",
  ECOMode: "显示器内置的画面预设",
};
export const needsConfirm = {
  OP_D6_PowerMode: "画面可能熄灭。如果没有自动恢复，请按显示器上的实体键唤醒。",
  OP_60_InputSource: "画面会转到另一个接口。请确认那里已经连接设备。",
};
// Effect names the monitor reports in English.
export const optionNames = {
  Red: "红色",
  Green: "绿色",
  Blue: "蓝色",
  RainBow: "彩虹",
  Rainbow: "彩虹",
  UserDefine: "自定义",
  Static: "常亮",
  Breathing: "呼吸",
  Flashing: "闪烁",
  Wave: "波浪",
  WaterWave: "水波",
  Audio: "随声音律动",
  Audio1: "随声音律动 1",
  Audio2: "随声音律动 2",
  Demo: "演示",
  Discolor: "变色",
  GradientShift: "渐变流动",
  SimpleShift: "平移",
  SimpleFilling: "填充",
  "1WayFilling": "单向填充",
  "2WayFilling": "双向填充",
  DripFill: "水滴填充",
  Spread_Fill: "扩散填充",
  SpreadingDripFill: "水滴扩散",
  LightPointSweep: "亮点扫过",
  DarkPointSweep: "暗点扫过",
  MotionPoint: "移动光点",
  Zoom: "缩放",
};
