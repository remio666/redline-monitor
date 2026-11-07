export const navigationGroups = [
  ["显示器", ["overview", "picture", "display"]],
  ["体验", ["esports", "lighting", "care"]],
  ["个人与系统", ["profiles", "stats", "advanced"]],
];

export const pageTabs = {
  profiles: [
    ["scenes", "我的场景"],
    ["history", "快照与撤销"],
  ],
  picture: [
    ["basic", "基础画面"],
    ["color", "色彩校准"],
    ["enhance", "HDR 与增强"],
  ],
  esports: [
    ["performance", "响应与画面"],
    ["assist", "游戏辅助"],
    ["sync", "游戏联动"],
  ],
  display: [
    ["mode", "显示模式"],
    ["connection", "连接与声音"],
  ],
  lighting: [
    ["effects", "灯效与配色"],
    ["channels", "RGB 通道"],
  ],
  advanced: [
    ["automation", "自动化"],
    ["diagnostics", "设备与诊断"],
    ["application", "应用设置"],
  ],
};

export function controlTab(c) {
  if (c.page === "picture") {
    if (/HDR|DCR|DCB|LocalDimming/.test(c.key)) return "enhance";
    if (
      /ColorTemperature|VideoGain|Saturation|Hue|BlackLevel|ColorGamut/.test(
        c.key,
      )
    )
      return "color";
    return "basic";
  }
  if (c.page === "esports")
    return /DialPoint|FrameCounter|SharpShooter|Assist|SpotLight|NightSight|ClearSight|LifeGlow|AutoVision/.test(
      c.key,
    )
      ? "assist"
      : "performance";
  if (c.page === "display") return "connection";
  if (c.page === "lighting")
    return /^(Foreground|Background)/.test(c.key) ? "channels" : "effects";
  if (c.page === "advanced") return "diagnostics";
  return "";
}

export function controlGroup(c) {
  if (/Saturation/.test(c.key)) return "六轴饱和度";
  if (/Hue/.test(c.key)) return "六轴色相";
  if (/BlackLevel/.test(c.key)) return "RGB 黑电平";
  if (/VideoGain/.test(c.key)) return "RGB 增益";
  if (/ColorTemperature|ColorGamut/.test(c.key)) return "色温与色域";
  if (/^(Foreground|Background)/.test(c.key))
    return c.key.startsWith("Foreground") ? "前景通道" : "背景通道";
  if (c.page === "care")
    return /Refresh|Warning/.test(c.key) ? "刷新与提醒" : "日常面板保护";
  if (c.page === "display")
    return /USB|Daisy/.test(c.key)
      ? "USB 与扩展"
      : /Audio/.test(c.key)
        ? "声音"
        : "输入与画面";
  if (c.page === "esports")
    return controlTab(c) === "assist"
      ? "瞄准与视觉辅助"
      : /Shadow|GameColor|CleanVision/.test(c.key)
        ? "游戏画面"
        : "响应与同步";
  if (c.page === "picture")
    return controlTab(c) === "enhance" ? "动态范围与增强" : "明暗与舒适度";
  if (c.page === "lighting") return "灯光效果";
  if (c.page === "advanced")
    return /Clock|Position|Phase/.test(c.key) ? "传统 VGA 调整" : "显示器系统";
  return "设置";
}

export const descriptions = {
  OP_10_Luminance: "调整显示器背光亮度",
  OP_12_Contrast: "调整明暗之间的层次",
  OP_14_SelectColorPreset: "选择适合当前环境的白点",
  Gamma: "调整中间调的明暗表现",
  LowBlueMode: "减少蓝光，适合长时间阅读",
  OverDrive: "提高像素响应速度，过高可能产生过冲",
  LowInputLag: "减少显示器内部处理延迟",
  ShadowControl: "提亮暗部，保留更多游戏细节",
  HDRMode: "显示器自身的 HDR 画面处理",
  ECOMode: "显示器内置的画面预设",
  OP_DC_DisplayApplication: "选择显示器内置的游戏预设",
  OP_60_InputSource: "切换后画面会转到对应接口",
  OP_62_AudioSpeakerVolume: "调整显示器内置扬声器",
};

export function animateSelection(element, previous) {
  if (
    !element ||
    !previous ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const next = element.getBoundingClientRect();
  if (!next.width || !previous.width) return;
  element.animate(
    [
      {
        transform: `translate(${previous.left - next.left}px,${previous.top - next.top}px) scale(${previous.width / next.width},${previous.height / next.height})`,
      },
      { transform: "translate(0,0) scale(1)" },
    ],
    { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" },
  );
}

export function applyAppearance(mode = "dark") {
  const choice = ["dark", "light", "system"].includes(mode) ? mode : "dark";
  const theme =
    choice === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : choice;
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem("redline-appearance", choice);
  } catch {}
  for (const button of document.querySelectorAll("[data-appearance]")) {
    button.classList.toggle("selected", button.dataset.appearance === choice);
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.appearance === choice),
    );
  }
  return choice;
}
