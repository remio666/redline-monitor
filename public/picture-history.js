export function pictureHistoryView(state, { escape: e, button }) {
  const { snapshots = [], history = [] } = state.pictures || {};
  const latest = history.find((entry) => !entry.undoneAt);
  const disabled = state.busy ? "disabled" : "";
  const time = (date) =>
    e(
      new Date(date).toLocaleString("zh-CN", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }),
    );
  return `<div class="card snapshot-intro"><div class="snapshot-mark" aria-hidden="true">↺</div><div><h2>记住现在的好画面</h2><p class="help-text">为当前显示器保存画面、电竞、灯光和 Windows HDR 状态，随时预览并找回。</p></div><form id="snapshot-form"><input type="text" id="snapshot-name" maxlength="50" required placeholder="例如：满意的日常画面" aria-label="快照名称"><button class="button primary" ${disabled}>保存画面快照</button></form></div><p class="help-text snapshot-scope">快照按显示器分别保存。分辨率、旋转、输入源、电源与一次性护理命令不包含在内。</p><div class="section-header"><h2>已保存的画面 <span class="count-pill">${snapshots.length} / 20</span></h2><span class="tag">当前显示器</span></div><div class="grid snapshot-grid">${snapshots.map((s) => `<article class="card snapshot-card"><div class="snapshot-miniature" aria-hidden="true"><i></i></div><h2>${e(s.name)}</h2><p class="help-text">${Object.keys(s.hardware).length} 项参数 · HDR ${s.windows.Enabled ? "开启" : "关闭"}</p><small>${time(s.createdAt)}</small><div class="inline-actions">${button("预览并恢复", "restore-picture", "secondary", `data-kind="snapshot" data-id="${s.id}" ${disabled}`)}${button("删除", "delete-picture", "text-button", `data-id="${s.id}" ${disabled}`)}</div></article>`).join("") || '<div class="empty full-width"><b>还没有画面快照</b>先保存一份满意的画面，再放心探索其他设置。</div>'}</div><div class="section-header"><h2>最近调整</h2><small>每台显示器保留 60 条</small></div><div class="card history-list">${history.map((h) => `<div class="history-row ${h.undoneAt ? "is-undone" : ""}"><span class="history-dot" aria-hidden="true">${h.undoneAt ? "✓" : "↺"}</span><div class="history-copy"><b>${e(h.label)}</b><small>${time(h.updatedAt)} · ${h.changes.length} 项变化${h.undoneAt ? " · 已撤销" : ""}</small><details><summary>查看变化</summary><div class="history-changes">${h.changes.map((c) => `<div><span>${e(c.key === "windowsHDR" ? "Windows HDR" : state.controls.find((v) => v.key === c.key)?.label || c.key)}</span><b>${e(typeof c.previous === "boolean" ? (c.previous ? "开启" : "关闭") : c.previous)} → ${e(typeof c.next === "boolean" ? (c.next ? "开启" : "关闭") : c.next)}</b></div>`).join("")}</div></details></div>${h.id === latest?.id ? button("撤销这次调整", "restore-picture", "secondary", `data-kind="undo" data-id="${h.id}" ${disabled}`) : `<span class="tag">${h.undoneAt ? "已撤销" : "历史记录"}</span>`}</div>`).join("") || '<div class="empty"><b>画面还没有调整记录</b>亮度、色彩、场景与 HDR 调整会记录在这里；连续调节会合并。</div>'}</div>`;
}
