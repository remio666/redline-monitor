import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export function pictureChanges(before, after) {
  const changes = Object.entries(before.hardware)
    .filter(
      ([key, value]) =>
        Number.isSafeInteger(value) && after.hardware[key] !== value,
    )
    .map(([key, previous]) => ({ key, previous, next: after.hardware[key] }));
  if (before.windows.Enabled !== after.windows.Enabled)
    changes.unshift({
      key: "windowsHDR",
      previous: before.windows.Enabled,
      next: after.windows.Enabled,
    });
  return changes;
}

export class PictureHistory {
  constructor(folder) {
    this.file = path.join(folder, "picture-history.json");
    try {
      this.data = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (
        this.data.version !== 1 ||
        !Array.isArray(this.data.snapshots) ||
        !Array.isArray(this.data.history)
      )
        throw Error("format");
    } catch {
      this.data = { version: 1, snapshots: [], history: [] };
    }
  }
  save() {
    fs.writeFileSync(this.file + ".tmp", JSON.stringify(this.data, null, 2));
    fs.renameSync(this.file + ".tmp", this.file);
  }
  view(monitor) {
    return {
      snapshots: this.data.snapshots.filter((s) => s.monitor === monitor),
      history: this.data.history
        .filter((s) => s.monitor === monitor)
        .map(({ before, after, mergeKey, ...summary }) => summary),
    };
  }
  snapshot(name, state) {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 50)
      throw Error("快照名称须为 1–50 个字符");
    if (this.view(state.monitor).snapshots.length >= 20)
      throw Error("每台显示器最多保存 20 个快照，请先删除旧快照");
    const snapshot = {
      id: crypto.randomUUID(),
      name: name.trim(),
      createdAt: new Date().toISOString(),
      ...structuredClone(state),
    };
    this.data.snapshots.unshift(snapshot);
    if (this.data.history[0]) this.data.history[0].mergeKey = null;
    this.save();
    return snapshot;
  }
  remove(id, monitor) {
    if (!this.data.snapshots.some((s) => s.id === id && s.monitor === monitor))
      throw Error("快照与当前显示器不匹配");
    this.data.snapshots = this.data.snapshots.filter((s) => s.id !== id);
    this.save();
  }
  record(before, after, label, mergeKey) {
    if (before.monitor !== after.monitor)
      throw Error("调整记录的显示器身份不一致");
    if (!pictureChanges(before, after).length) return null;
    const previous = this.data.history[0];
    // Only uninterrupted adjustments of the same control form one undo gesture.
    if (
      mergeKey &&
      previous?.mergeKey === mergeKey &&
      previous.monitor === before.monitor &&
      !previous.undoneAt &&
      Date.now() - Date.parse(previous.updatedAt) < 1800
    ) {
      previous.after = structuredClone(after);
      previous.updatedAt = new Date().toISOString();
      previous.changes = pictureChanges(previous.before, after);
      if (!previous.changes.length) this.data.history.shift();
      this.save();
      return previous;
    }
    const entry = {
      id: crypto.randomUUID(),
      monitor: before.monitor,
      label,
      mergeKey,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      before: structuredClone(before),
      after: structuredClone(after),
      changes: pictureChanges(before, after),
    };
    this.data.history.unshift(entry);
    // Keep the newest 60 entries for each physical identity.
    const counts = new Map();
    this.data.history = this.data.history.filter((s) => {
      counts.set(s.monitor, (counts.get(s.monitor) || 0) + 1);
      return counts.get(s.monitor) <= 60;
    });
    this.save();
    return entry;
  }
  latest(monitor) {
    return this.data.history.find((s) => s.monitor === monitor && !s.undoneAt);
  }
  undoTarget(id, monitor, current) {
    const entry = this.latest(monitor);
    if (!entry || entry.id !== id)
      throw Error("请从当前显示器最近的一次调整开始撤销");
    const target = {
      monitor,
      windows: structuredClone(current.windows),
      hardware: {},
    };
    for (const change of entry.changes) {
      if (change.key === "windowsHDR") target.windows.Enabled = change.previous;
      else target.hardware[change.key] = change.previous;
    }
    return { entry, target };
  }
  undone(id) {
    const entry = this.data.history.find((s) => s.id === id);
    if (entry) entry.undoneAt = new Date().toISOString();
    this.save();
  }
}
