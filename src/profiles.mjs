import { definitions, validateValue } from "./controls.mjs";
export const profileOrder = [
  "OP_DC_DisplayApplication",
  "ECOMode",
  "HDRMode",
  "OP_14_SelectColorPreset",
];
export function safeProfileKey(key) {
  return (
    definitions.some((d) => d.key === key && !d.confirm) &&
    !/PowerMode|OSDLanguage|PixelRefresh|InputSource|OP_CA_OSD/.test(key)
  );
}
export function orderedValues(values) {
  const rank = (key) =>
    profileOrder.includes(key) ? profileOrder.indexOf(key) : 100;
  return Object.entries(values).sort((a, b) => rank(a[0]) - rank(b[0]));
}
export function profileDiff(values, controls) {
  return orderedValues(values).map(([key, value]) => {
    const c = controls.find((c) => c.key === key);
    let reason = null;
    try {
      if (!safeProfileKey(key)) throw Error("该参数不允许加入场景");
      validateValue(c, value);
    } catch (e) {
      reason = e.message;
    }
    return {
      key,
      label: c?.label || key,
      previous: c?.value ?? null,
      next: value,
      changed: c?.value !== value,
      available: !reason,
      reason,
    };
  });
}
export function parseProfileImport(document, controls) {
  if (
    !document ||
    document.format !== "redline-profile" ||
    document.version !== 1 ||
    !Array.isArray(document.profiles) ||
    !document.profiles.length ||
    document.profiles.length > 50
  )
    throw Error("不是有效的 Redline 场景文件");
  return document.profiles.map((p) => {
    if (
      typeof p.name !== "string" ||
      !p.name.trim() ||
      p.name.length > 50 ||
      !p.values ||
      typeof p.values !== "object" ||
      Array.isArray(p.values)
    )
      throw Error("场景名称或参数无效");
    const entries = Object.entries(p.values);
    if (
      !entries.length ||
      entries.length > definitions.length ||
      entries.some(([k, v]) => !safeProfileKey(k) || !Number.isSafeInteger(v))
    )
      throw Error("场景包含不允许的参数");
    const diff = profileDiff(p.values, controls),
      unavailable = diff.filter((d) => !d.available);
    if (unavailable.length)
      throw Error(
        "当前显示器无法导入这些参数：" +
          unavailable.map((d) => d.label).join("、"),
      );
    return { name: p.name.trim(), values: Object.fromEntries(entries) };
  });
}
