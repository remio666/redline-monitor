export const definitions = [
  ["OP_10_Luminance", "亮度", "picture", "SetLuminance", 16],
  ["OP_12_Contrast", "对比度", "picture", "SetContrast", 18],
  [
    "OP_0C_ColorTemperatureRequest",
    "色温数值（设备单位）",
    "picture",
    null,
    12,
    null,
    "hidden",
  ],
  ["OP_14_SelectColorPreset", "色温预设", "picture", "SetColorTemplate", 20],
  [
    "OP_16_VideoGainDriveRed",
    "红色增益",
    "picture",
    "SetVideoGainDriveRed",
    22,
  ],
  [
    "OP_18_VideoGainDriveGreen",
    "绿色增益",
    "picture",
    "SetVideoGainDriveGreen",
    24,
  ],
  [
    "OP_1A_VideoGainDriveBlue",
    "蓝色增益",
    "picture",
    "SetVideoGainDriveBlue",
    26,
  ],
  ["Gamma", "Gamma", "picture", "SetGamma", 18, "F8E1"],
  ["DCBMode", "DCB 色彩增强", "picture", "SetDCBModel", 8, "F8E1"],
  ["OP_87_Sharpness", "锐度", "picture", "SetSharpness", 135],
  ["HDRMode", "HDR 画面模式", "picture", "SetHDR", 82, "F8E1"],
  ["LowBlueMode", "低蓝光", "picture", "SetLowBlueModel", 89, "F8E1"],
  [
    "OP_DC_DisplayApplication",
    "游戏模式",
    "esports",
    "SetMonitorGameMode",
    220,
  ],
  ["OverDrive", "Overdrive 响应加速", "esports", "SetOverDrive", 81, "F8E1"],
  ["ShadowControl", "暗部增强", "esports", "SetShadowControl", 88, "F8E1"],
  ["GameColor", "游戏色彩", "esports", "SetGameColor", 87, "F8E1"],
  ["DialPoint", "硬件准星", "esports", "SetDialPoint", 90, "F8E1"],
  [
    "FrameCounter",
    "刷新率计数器位置",
    "esports",
    "SetFrameCounter",
    91,
    "F8E1",
  ],
  ["LowInputLag", "低输入延迟", "esports", null, 85, "F8E1", "hidden"],
  ["CleanVision", "清晰视觉", "esports", null, 20, "F8E1", "hidden"],
  ["DCR", "动态对比度", "picture", "SetDCR", 19, "F8E1"],
  ["OP_60_InputSource", "输入源", "display", "SetSource", 96],
  ["OP_62_AudioSpeakerVolume", "显示器音量", "display", "SetVolume", 98],
  ["OP_8D_AudioMute", "静音", "display", "SetMute", 141],
  ["OP_86_DisplayScaling", "画面比例", "display", "SetImageRatio", 134],
  ["USBCharging", "待机 USB 充电", "display", "SetUsbCharing", 86, "F8E1"],
  ["LEDColor", "灯光颜色", "lighting", "SetLEDColor", 83, "F8E1"],
  ["LEDIntensity", "灯光亮度", "lighting", "SetLEDIntensity", 84, "F8E1"],
  ["LightFX", "灯效开关", "lighting", "SetLightFX", 96, "F8E1"],
  ["LightFXMode", "灯光效果", "lighting", "SetLightFXMode", 97, "F8E1"],
  ["Pattern", "灯光图案", "lighting", "SetSetPattern", 98, "F8E1"],
  ["ECOMode", "节能场景", "picture", "SetECOMode", 17, "F8E1"],
  ["OP_CC_OSDLanguage", "OSD 语言", "advanced", null, 204, null, "hidden"],
  ["OP_CA_OSD", "OSD 按键菜单", "advanced", null, 202, null, "hidden"],
  ["OP_D6_PowerMode", "显示器电源", "advanced", null, 214, null, "hidden"],
  ["OP_F2_PowerLED", "电源指示灯", "advanced", null, 242, null, "hidden"],
  ["OP_0E_Clock", "VGA 时钟", "advanced", "SetClock", 14],
  ["OP_3E_ClockPhase", "VGA 相位", "advanced", "SetPhase", 62],
  ["OP_20_HorizontalPositionPhase", "水平位置", "advanced", "SetHPosition", 32],
  ["OP_30_VerticalPositionPhase", "垂直位置", "advanced", "SetVPosition", 48],
  ...[
    "ForegroundR",
    "ForegroundG",
    "ForegroundB",
    "BackgroundR",
    "BackgroundG",
    "BackgroundB",
  ].map((key, i) => [
    key,
    ["前景红", "前景绿", "前景蓝", "背景红", "背景绿", "背景蓝"][i],
    "lighting",
    null,
    99 + i,
    "F8E1",
  ]),
].map(([key, label, page, method, code, protocol, extra]) => ({
  key,
  label,
  page,
  method,
  code,
  protocol: protocol || "standard",
  hidden: extra === "hidden",
}));
for (const [i, color] of ["红", "黄", "绿", "青", "蓝", "品红"].entries()) {
  definitions.push({
    key: `OP_${(0x59 + i).toString(16).toUpperCase()}_Saturation`,
    label: `${color}色饱和度（MCCS）`,
    page: "picture",
    method: null,
    code: 0x59 + i,
    protocol: "standard",
    hidden: true,
  });
  definitions.push({
    key: `OP_${(0x9b + i).toString(16).toUpperCase()}_Hue`,
    label: `${color}色色相（MCCS）`,
    page: "picture",
    method: null,
    code: 0x9b + i,
    protocol: "standard",
    hidden: true,
  });
}
for (const [i, color] of ["红", "绿", "蓝"].entries())
  definitions.push({
    key: `OP_${(0x6c + i * 2).toString(16).toUpperCase()}_BlackLevel`,
    label: `${color}色黑电平`,
    page: "picture",
    method: null,
    code: 0x6c + i * 2,
    protocol: "standard",
    hidden: true,
  });
const extensions = {
  "06_SharpShooter_Size": ["狙击镜大小", "esports"],
  "12_USB_C": ["USB-C 模式", "display"],
  "13_USB_StandbyMode": ["USB 待机模式", "display"],
  "18_LocalDimming": ["局部调光", "picture"],
  "20_ColorGamut": ["色域", "picture"],
  "21_DaisyChain": ["菊花链", "display"],
  "34_PixelOrbiting": ["像素位移", "care"],
  "35_ScreenSaver": ["屏幕保护", "care"],
  "36_PixelRefresh": ["像素刷新", "care"],
  "40_AdaptiveSync": ["Adaptive-Sync", "esports"],
  "43_AutoWarning": ["自动护理提醒", "care"],
  "45_ShadowBoost": ["Shadow Boost", "esports"],
  "46_LEA": ["局部亮度保护", "care"],
  "4C_MultiLogoProtection": ["标志保护", "care"],
  "4D_BoundaryDimmer": ["边界调暗", "care"],
  "4E_TaskbarDimmer": ["任务栏调暗", "care"],
  "4F_ThermalProtection": ["热保护", "care"],
  "61_AutoPixelRefresh": ["自动像素刷新", "care"],
  "67_RaceAssist": ["竞速辅助", "esports"],
  "68_SpotLight": ["聚光辅助", "esports"],
  "69_NightSight": ["夜视辅助", "esports"],
  "6A_ClearSight": ["清晰视野", "esports"],
  "6B_LifeGlow": ["生命光效", "esports"],
  "6C_AutoVision": ["AI Vision", "esports"],
};
for (const [suffix, [label, page]] of Object.entries(extensions))
  definitions.push({
    key: "EXT_OP_E2A0_" + suffix,
    label,
    page,
    method: "SetE2A0_ExternOSD_Uncached",
    code: parseInt(suffix, 16),
    protocol: "E2A0",
    confirm: suffix.startsWith("36_"),
    command: suffix.startsWith("36_"),
  });
for (const [suffix, kind, color] of [
  ["71", "Saturation", "R"],
  ["72", "Saturation", "Y"],
  ["73", "Saturation", "G"],
  ["74", "Saturation", "C"],
  ["75", "Saturation", "B"],
  ["76", "Saturation", "M"],
  ["78", "Hue", "R"],
  ["79", "Hue", "Y"],
  ["7A", "Hue", "G"],
  ["7B", "Hue", "C"],
  ["7C", "Hue", "B"],
  ["7D", "Hue", "M"],
])
  definitions.push({
    key: `EXT_OP_F8E1_${suffix}_${kind}${color}`,
    label: `${color} ${kind === "Hue" ? "色相" : "饱和度"}`,
    page: "picture",
    method: "SetSaturationOrHue",
    code: parseInt(suffix, 16),
    protocol: "F8E1",
  });

const words = {
  OFF: "关闭",
  ON: "开启",
  Low: "低",
  Slow: "慢速",
  Fast: "快速",
  Strongest: "最强",
  Clone: "镜像",
  Extend: "扩展",
  Panel_Native: "面板原生",
  Dynamic: "动态",
  Static: "静态",
  Breathing: "呼吸",
  Flashing: "闪烁",
  Rainbow: "彩虹",
  Wave: "波浪",
  WaterWave: "水波",
  SimpleShift: "单色轮换",
  GradientShift: "渐变轮换",
  Audio: "音频律动",
  Audio1: "音频律动 1",
  Audio2: "音频律动 2",
  SniperScope_Num_1_0: "1.0×",
  SniperScope_Num_1_5: "1.5×",
  SniperScope_Num_2_0: "2.0×",
  USB_2_0: "USB 2.0",
  USB_3_2: "USB 3.2",
  Level1: "等级 1",
  Level2: "等级 2",
  Level3: "等级 3",
  Off: "关闭",
  On: "开启",
  Weak: "弱",
  Medium: "中",
  Strong: "强",
  Boost: "极速",
  Warm: "暖色",
  Normal: "标准",
  Cool: "冷色",
  UserRGB: "自定义 RGB",
  Racing: "竞速",
  Gamer1: "玩家 1",
  Gamer2: "玩家 2",
  Gamer3: "玩家 3",
  HDRPicture: "HDR 图片",
  HDRMovie: "HDR 电影",
  HDRGame: "HDR 游戏",
  ECOMode_STANDARD: "标准",
  ECOMode_TEXT: "文字",
  ECOMode_INTERNET: "网页",
  ECOMode_GAME: "游戏",
  ECOMode_MOVIE: "电影",
  ECOMode_SPORT: "运动",
  ECOMode_Reading: "阅读",
  ECOMode_Uniformity: "均匀度",
  LowBlueMode_Off: "关闭",
  LowBlueMode_Weak: "弱",
  LowBlueMode_Medium: "中",
  LowBlueMode_Strong: "强",
  LowBlueMode_Reading: "阅读",
  LowBlueMode_Multimedia: "多媒体",
  LowBlueMode_Internet: "网页",
  LowBlueMode_Office: "办公",
  LowBlueMode_WeakBlueLight: "低蓝光",
  SleepWithNoLED: "休眠",
  SleepManualPowerOn: "关机（按实体键唤醒）",
  DCR_Off: "关闭",
  DCR_On: "开启",
  DCBOff: "关闭",
  FullEnhance: "全色增强",
  NatureSkin: "自然肤色",
  SkyBlue: "蔚蓝风景",
  GreenField: "绿茵场景",
  AutoDetect: "自动检测",
  Demo: "演示",
  Ratio_FullScaleMax__1: "全屏",
  Ratio_FullScaleRatio__2: "保持比例",
  Ratio_1_1__0: "1:1",
  Ratio_17_4_3__3: "17 英寸 · 4:3",
  Ratio_19_4_3__4: "19 英寸 · 4:3",
  Ratio_19_5_4__5: "19 英寸 · 5:4",
  Ratio_19W_16_10__6: "19 英寸 · 16:10",
  Ratio_215W_16_9__7: "21.5 英寸 · 16:9",
  Ratio_22W_16_10__8: "22 英寸 · 16:10",
  Ratio_23W_16_9__9: "23 英寸 · 16:9",
  Ratio_236_16_9__10: "23.6 英寸 · 16:9",
  Ratio_24W_16_9__11: "24 英寸 · 16:9",
};
export function friendly(name) {
  const extra = {
    OSD_Disabled: "禁用屏幕按键菜单",
    OSD_Enabled: "启用屏幕按键菜单",
    FrameCounter_Off: "关闭",
    FrameCounter_RightUp: "右上",
    FrameCounter_RightDown: "右下",
    FrameCounter_LeftDown: "左下",
    FrameCounter_LeftUp: "左上",
    DialPoint_Off: "关闭",
    DialPoint_On: "开启",
  };
  if (extra[name]) return extra[name];
  const clean = name.replace(
    /^(LightFXMode|LightFX|LEDColor|LEDIntensity|Pattern)_/,
    "",
  );
  return (
    words[name] ||
    words[clean] ||
    clean.replace(/^Num_/, "").replaceAll("_", " ")
  );
}
export function nativeRequest(def, display, action = "get", value) {
  return {
    action,
    display,
    code: def.code,
    extended: def.protocol !== "standard",
    pre: def.protocol === "E2A0" ? 226 : 248,
    command: def.protocol === "E2A0" ? 160 : 225,
    ...(value === undefined ? {} : { value }),
  };
}
export function buildControls(support, records, nativeValues = {}) {
  return definitions.map((def) => {
    const cap = support.find((c) => c.Name === def.key),
      raw = nativeValues[def.key] || records[def.key];
    const supported = !!cap?.IsSupport;
    const options = (cap?.SupportChild || [])
      .filter((o) => o.IsSupport)
      .map((o) => ({ value: o.value, label: friendly(o.Name) }));
    const readable = !!(
      raw &&
      raw.Value !== null &&
      raw.Value !== undefined &&
      raw.err_code !== 9 &&
      (raw.code === undefined || raw.code === 0)
    );
    const max = raw?.MaxValue || 0,
      value = readable ? raw.Value : null;
    const editable =
      supported &&
      readable &&
      (options.length > 0 || max > 0) &&
      !(def.key === "OP_CA_OSD" && value === 255);
    return {
      ...def,
      supported,
      editable,
      value,
      max,
      step:
        records[def.key]?.StepValue ||
        { ShadowControl: 10, OP_87_Sharpness: 10 }[def.key] ||
        1,
      options,
      reason: !supported
        ? "当前显示器不支持"
        : !readable
          ? raw?.error || "当前模式未返回可用值"
          : !editable
            ? "当前模式不可调节"
            : null,
    };
  });
}
export function validateValue(control, value) {
  if (!control?.editable) throw new Error(control?.reason || "功能不可用");
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n))
    throw new Error("参数必须为整数");
  if (control.options.length) {
    if (!control.options.some((o) => Number(o.value) === n))
      throw new Error("不支持此选项");
  } else if (n < 0 || n > control.max || n % control.step !== 0)
    throw new Error("参数超出显示器允许的范围或步进");
  return n;
}
