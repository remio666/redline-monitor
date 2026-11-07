// Serial transport with latest-value coalescing. A failure cancels queued writes;
// no value is reported confirmed until execute() has completed its readback.
export class ControlQueue {
  constructor({ execute, changed, delay = 90 }) {
    this.execute = execute;
    this.changed = changed;
    this.delay = delay;
    this.pending = new Map();
    this.active = null;
    this.running = null;
  }
  view() {
    return [this.active, ...this.pending.values()]
      .filter(Boolean)
      .map(({ key, value, monitor }) => ({ key, value, monitor }));
  }
  enqueue(monitor, key, value) {
    const id = monitor + ":" + key;
    const result = new Promise((resolve, reject) => {
      const existing = this.pending.get(id);
      if (existing) {
        existing.value = value;
        existing.waiters.push({ resolve, reject, value });
      } else
        this.pending.set(id, {
          monitor,
          key,
          value,
          waiters: [{ resolve, reject, value }],
        });
    });
    this.changed();
    if (!this.running) this.running = this.drain();
    return result;
  }
  async drain() {
    try {
      while (this.pending.size) {
        await new Promise((resolve) => setTimeout(resolve, this.delay));
        const [id, job] = this.pending.entries().next().value;
        this.pending.delete(id);
        this.active = job;
        this.changed();
        try {
          const result = await this.execute(job);
          for (const waiter of job.waiters)
            waiter.resolve({
              ...result,
              confirmed: !!result.confirmed && waiter.value === job.value,
              superseded: waiter.value !== job.value,
            });
        } catch (error) {
          for (const waiter of job.waiters) waiter.reject(error);
          for (const queued of this.pending.values())
            for (const waiter of queued.waiters)
              waiter.reject(
                new Error(
                  "前一项调整失败，已取消等待中的设置：" + error.message,
                ),
              );
          this.pending.clear();
        }
        this.active = null;
        this.changed();
      }
    } finally {
      this.running = null;
      this.changed();
    }
  }
}
