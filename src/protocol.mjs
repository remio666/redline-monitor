import fs from "node:fs";
import { definitions } from "./controls.mjs";
const data = JSON.parse(
  fs.readFileSync(new URL("./protocol-data.json", import.meta.url)),
);

// Preserve the nested vendor namespaces; flattening E2(A0(...)) loses meaning.
export function parseCapabilities(text) {
  const tokens = String(text).match(/[A-Za-z0-9_.+-]+|[()]/g) || [];
  let i = 0;
  function group() {
    const nodes = [];
    while (i < tokens.length) {
      const name = tokens[i++];
      if (name === ")") return nodes;
      if (name === "(") {
        nodes.push(...group());
        continue;
      }
      const children = tokens[i] === "(" ? (i++, group()) : null;
      nodes.push({ name, children });
    }
    return nodes;
  }
  const tree = group(),
    find = (nodes, name) =>
      nodes.find((n) => n.name.toLowerCase() === name.toLowerCase());
  const vcp = find(tree, "vcp")?.children || [];
  const numeric = (nodes) =>
    new Map(
      (nodes || [])
        .filter((n) => /^[0-9a-f]{1,2}$/i.test(n.name))
        .map((n) => [parseInt(n.name, 16), n]),
    );
  const standard = numeric(vcp),
    extended = {};
  for (const [prefix, sub, protocol] of [
    [248, 225, "F8E1"],
    [226, 160, "E2A0"],
  ])
    extended[protocol] = numeric(
      numeric(standard.get(prefix)?.children).get(sub)?.children,
    );
  return {
    tree,
    standard,
    extended,
    model:
      find(tree, "model")
        ?.children?.map((n) => n.name)
        .join(" ") || "",
  };
}
export const supportBits = {
  ECOMode: 1,
  Gamma: 2,
  DCR: 4,
  DCBMode: 8,
  OverDrive: 16,
  HDRMode: 32,
  LEDColor: 64,
  LEDIntensity: 128,
  LowInputLag: 256,
  USBCharging: 512,
  GameColor: 1024,
  ShadowControl: 2048,
  LowBlueMode: 4096,
  LightFX: 8192,
  DialPoint: 16384,
  FrameCounter: 32768,
};
const enumNames = {
  Gamma: "Gamma_E",
  OverDrive: "OverDrive_E",
  DCBMode: "DCBModel_E",
  HDRMode: "StandardHDR_4",
  ECOMode: "ECOMode_E",
  DCR: "DCR_E",
  LowBlueMode: "LowBlueMode_E",
  DialPoint: "DialPoint_E",
  FrameCounter: "FrameCounter_E",
  CleanVision: "CleanVision_E",
  LEDColor: "LEDColor_E",
  LEDIntensity: "LEDIntensity_E",
  LightFX: "LightFX_E",
  Pattern: "Pattern_E",
  LowInputLag: "SwitchFlag_E",
  USBCharging: "SwitchFlag_E",
};
const e2Enums = {
  "06": "E2A0_06_SharpShooterSize_E",
  12: "E2A0_12_USB_C_E",
  18: "E2A0_18_LocalDimming_E",
  20: "E2A0_20_ColorGamut_E",
  21: "E2A0_21_DaisyChain_E",
  34: "E2A0_34_PixelOrbiting_E",
  35: "E2A0_35_ScreenSaver_E",
  45: "E2A0_45_ShadowBoost_E",
  "4C": "E2A0_OLEDStatus_E",
  "4D": "E2A0_OLEDStatus_E",
  "4E": "E2A0_OLEDStatus_E",
  68: "E2A0_68_SpotLight_E",
  69: "E2A0_69_NightLight_E",
};
export function optionsFor(def, node, raw) {
  const advertised =
    node?.children
      ?.filter((n) => /^[0-9a-f]{1,4}$/i.test(n.name))
      .map((n) => parseInt(n.name, 16)) || [];
  let kind = enumNames[def.key];
  if (def.protocol === "E2A0")
    kind =
      e2Enums[def.code.toString(16).toUpperCase().padStart(2, "0")] ||
      "SwitchFlag_E";
  if (def.key === "HDRMode")
    kind =
      raw?.MaxValue <= 1
        ? "StandardHDR_1"
        : raw?.MaxValue === 3
          ? "StandardHDR_3"
          : "StandardHDR_4";
  if (def.key === "LightFXMode")
    kind =
      "LightFXMode_" +
      ({ 12: "C", 13: "D", 14: "E", 15: "F", 16: "10" }[raw?.MaxValue] ||
        "Unknown");
  let entries = data.enums[kind] || [];
  if (def.key === "OP_CA_OSD")
    entries = [
      { name: "OSD_Disabled", value: 1 },
      { name: "OSD_Enabled", value: 2 },
    ];
  if (def.key === "OP_8D_AudioMute")
    entries = [
      { name: "On", value: 1 },
      { name: "Off", value: 2 },
    ];
  const labels =
    def.protocol === "standard"
      ? data.standardLabels[def.code.toString(16)] || {}
      : {};
  const values = advertised.length
    ? advertised
    : entries
        .map((e) => e.value)
        .filter(
          (v) =>
            def.key === "DCBMode" ||
            (Number.isFinite(raw?.MaxValue) &&
              (v <= raw.MaxValue ||
                (def.protocol === "standard" && raw.MaxValue === 0))),
        );
  return values
    .filter((v) => !(def.key === "HDRMode" && raw?.MaxValue === 6 && v === 5))
    .map((value) => ({
      value,
      Name:
        entries.find((e) => e.value === value)?.name ||
        labels[value] ||
        String(value),
      IsSupport: true,
    }));
}
export function supportFor(caps, mask, values) {
  const list = definitions.map((def) => {
    const node =
      def.protocol === "standard"
        ? caps.standard.get(def.code)
        : caps.extended[def.protocol]?.get(def.code);
    const raw = values[def.key];
    const declared =
      !!node ||
      !!(supportBits[def.key] & mask) ||
      ([
        "LightFXMode",
        "Pattern",
        "ForegroundR",
        "ForegroundG",
        "ForegroundB",
        "BackgroundR",
        "BackgroundG",
        "BackgroundB",
      ].includes(def.key) &&
        !!(mask & 8192));
    const hidden =
      def.key === "CleanVision" && raw?.code === 0 && raw.MaxValue > 0;
    return {
      Name: def.key,
      value: def.code,
      IsSupport: declared || hidden,
      SupportChild: optionsFor(def, node, raw),
      source: node
        ? "capabilities"
        : hidden
          ? "known-extension-read"
          : declared
            ? "vendor-support-bits"
            : "unavailable",
    };
  });
  list.push({
    Name: "OP_04_RestoreFactoryDefaults",
    IsSupport: caps.standard.has(4),
    SupportChild: [],
  });
  return list;
}
