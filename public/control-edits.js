export class ControlEdits {
  constructor({ post, changed, failed }) {
    this.post = post;
    this.changed = changed;
    this.failed = failed;
    this.items = new Map();
    this.sequence = 0;
  }
  get(monitor, key) {
    return this.items.get(monitor + ":" + key);
  }
  pending(monitor) {
    return [...this.items.values()].some(
      (e) => e.monitor === monitor && ["waiting", "applying"].includes(e.phase),
    );
  }
  value(state, control) {
    const own = this.get(state.selected, control.key);
    if (own && ["waiting", "applying"].includes(own.phase)) return own.value;
    return (
      state.pendingControls
        ?.filter((e) => e.monitor === state.selected && e.key === control.key)
        .at(-1)?.value ?? control.value
    );
  }
  status(state, key) {
    const own = this.get(state.selected, key);
    if (own?.phase === "waiting") return "等待应用";
    if (
      own?.phase === "applying" ||
      state.pendingControls?.some(
        (e) => e.monitor === state.selected && e.key === key,
      )
    )
      return "正在应用 · 等待回读";
    if (own?.phase === "confirmed") return "已回读确认";
    if (own?.phase === "error") return "未确认 · 请重试";
    return "";
  }
  submit(monitor, key, value, delayed = false) {
    const id = monitor + ":" + key;
    clearTimeout(this.items.get(id)?.timer);
    const edit = {
      monitor,
      key,
      value: Number(value),
      phase: delayed ? "waiting" : "applying",
      sequence: ++this.sequence,
    };
    this.items.set(id, edit);
    this.changed();
    const send = async () => {
      edit.phase = "applying";
      this.changed();
      try {
        const result = await this.post({ monitor, key, value: edit.value });
        if (this.items.get(id) !== edit) return;
        edit.phase =
          result.confirmed && !result.superseded
            ? "confirmed"
            : result.superseded
              ? "superseded"
              : "error";
      } catch (error) {
        if (this.items.get(id) !== edit) return;
        edit.phase = "error";
        this.failed(error);
      } finally {
        this.changed();
        if (this.items.get(id) === edit && edit.phase !== "error")
          edit.timer = setTimeout(() => {
            if (this.items.get(id) === edit) {
              this.items.delete(id);
              this.changed();
            }
          }, 2600);
      }
    };
    if (delayed) edit.timer = setTimeout(send, 120);
    else return send();
  }
}
