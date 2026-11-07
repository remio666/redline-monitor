export function profilesView(state, { escape: e, button }) {
  const local = state.profiles.filter((p) => p.monitor === state.selected);
  return `<div class="profile-intro card"><div><span class="eyebrow">YOUR PERSONAL PRESETS</span><h2>保存当前画面</h2><p class="help-text">保存画面、电竞和灯光参数；应用前预览差异，失败后自动回退。</p></div><form class="profile-form" id="profile-form"><input type="text" maxlength="50" id="profile-name" placeholder="例如：夜间排位 / 日常办公" aria-label="配置名称" required><button class="button primary" ${state.busy ? "disabled" : ""}>保存当前配置</button></form></div><div class="section-header"><h2>我的场景 <span class="count-pill">${local.length}</span></h2><div class="inline-actions compact"><a class="button secondary" href="/api/profile/export" download>导出当前屏幕场景</a>${button("导入场景", "import-profiles")}</div></div><div class="grid">${state.profiles.map((p) => `<div class="card profile-card"><div class="profile-topline"><span class="profile-symbol">${e(p.name.slice(0, 1))}</span><span class="tag">${p.monitor === state.selected ? "当前显示器" : "其他显示器"}</span></div><h2>${e(p.name)}</h2><p>${Object.keys(p.values).length} 项硬件设置 · ${e(new Date(p.createdAt).toLocaleDateString("zh-CN"))}</p><div class="profile-actions">${button("预览并应用", "apply-profile", "primary", `data-id="${p.id}" ${p.monitor !== state.selected || state.busy ? "disabled" : ""}`)}${button("重命名", "rename-profile", "secondary", `data-id="${p.id}"`)}<a class="button secondary" href="/api/profile/export?id=${encodeURIComponent(p.id)}" download>导出</a>${button("删除", "delete-profile", "text-button", `data-id="${p.id}"`)}</div></div>`).join("") || '<div class="empty full-width"><b>从现在的画面，开始第一个场景。</b>保存后可在电竞中心为游戏绑定它。</div>'}</div>`;
}
export function gameSyncView(state, { escape: e, button, control }) {
  const sync = state.data.GameSync?.Tag || {},
    modes = control("OP_DC_DisplayApplication")?.options || [],
    profiles = state.profiles.filter((p) => p.monitor === state.selected);
  const options = (selected) =>
    `<optgroup label="显示器游戏模式">${modes.map((m) => `<option value="m:${m.value}" ${selected === "m:" + m.value ? "selected" : ""}>${e(m.label)}</option>`).join("")}</optgroup>${profiles.length ? `<optgroup label="完整场景 · 含灯光">${profiles.map((p) => `<option value="p:${p.id}" ${selected === "p:" + p.id ? "selected" : ""}>${e(p.name)}</option>`).join("")}</optgroup>` : ""}`;
  return `<div class="section-header"><h2>跟随你的游戏</h2><span class="tag">模式 / 完整场景</span></div><div class="card"><div class="binding-heading"><div><h2>自动切换专属画面</h2><p class="help-text">前台游戏进入时应用绑定，离开后恢复进入前的完整参数。</p></div><label class="toggle"><input type="checkbox" data-service-switch="GameSyncStart" ${sync.GameSyncChgMode?.Value ? "checked" : ""}>游戏联动</label></div><form id="game-binding-form"><input type="text" id="game-process" maxlength="120" placeholder="进程名，例如 cs2.exe" aria-label="绑定游戏进程" required><select id="game-binding-target" aria-label="绑定游戏模式或场景">${options("m:0")}</select><button class="button secondary" ${modes.length || profiles.length ? "" : "disabled"}>添加绑定</button></form><div class="bindings-list">${(sync.GameSyncList?.Value || []).map((p) => `<div class="list-row binding-row"><label class="toggle"><input type="checkbox" data-game-toggle="${e(p.ProccessName)}" ${p.bOpen ? "checked" : ""}>${e(p.AppName || p.ProccessName)}</label><select aria-label="${e(p.ProccessName)}游戏模式或场景" data-game-target="${e(p.ProccessName)}"><option value="" disabled ${!p.profileId && p.sApplicationUseMode === "" ? "selected" : ""}>选择模式或场景</option>${options(p.profileId ? "p:" + p.profileId : "m:" + p.sApplicationUseMode)}</select>${p.bound ? button("移除", "remove-binding", "text-button", `data-process="${e(p.ProccessName)}" aria-label="移除 ${e(p.ProccessName)} 绑定"`) : "<span></span>"}</div>`).join("") || '<div class="empty"><b>还没有进程绑定</b>可先填写游戏进程名，或刷新读取已打开的窗口。</div>'}</div></div>`;
}
export function lightingView(
  state,
  { escape: e, toolbar, filteredCards, controlsFor, control },
) {
  function palette(prefix, label) {
    const channels = ["R", "G", "B"].map((c) => control(prefix + c)),
      ready = channels.every((c) => c?.editable && c.max > 0);
    const hex =
      "#" +
      channels
        .map((c) =>
          Math.round(((c?.value || 0) * 255) / (c?.max || 255))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    return `<form class="card palette-card" data-color-form="${prefix}"><div class="card-title"><h2>${label}</h2><span class="tag">RGB</span></div><div class="palette-preview" style="--swatch:${hex}"><span>${label}</span><b data-color-hex>${hex.toUpperCase()}</b></div><div class="palette-actions"><label class="color-input-label">选择颜色<input id="palette-${prefix}" type="color" aria-label="${label}" data-palette="${prefix}" value="${hex}" ${ready ? "" : "disabled"}></label><button class="button primary" ${ready && !state.busy ? "" : "disabled"}>应用配色</button></div><p class="help-text">${ready ? "三个通道一起应用；任一写入失败时恢复原配色。" : "当前显示器未提供完整的 RGB 灯光通道。"}</p></form>`;
  }
  return `${toolbar()}<div class="lighting-header"><div><span class="eyebrow">LIGHT UP YOUR SPACE</span><h2>自定义配色</h2><p class="help-text">效果、亮度与自定义配色，可一起保存在场景中。</p></div><div class="light-orbit" aria-hidden="true"><i></i></div></div><div class="grid palette-grid">${palette("Foreground", "前景色")}${palette("Background", "背景色")}</div><div class="section-header"><h2>效果与通道</h2></div>${filteredCards(controlsFor("lighting"))}`;
}
export function careView(state, { toolbar, filteredCards, controlsFor }) {
  const available = state.controls.filter(
    (c) => c.page === "care" && c.editable,
  ).length;
  return `<div class="care-banner"><span class="care-symbol" aria-hidden="true">◇</span><div><span class="eyebrow">LONGEVITY IN EVERY PIXEL</span><h2>OLED 面板护理</h2><p class="help-text">${available ? `${available} 项护理控制已就绪。像素刷新为一次性请求，完成状态由显示器确认。` : "当前显示器未报告 OLED 护理能力。支持的设备连接后会自动显示对应控制。"}</p></div></div>${toolbar()}${filteredCards(controlsFor("care"))}`;
}
