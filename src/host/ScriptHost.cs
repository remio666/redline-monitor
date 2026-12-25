using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Text;
using System.Threading;
using Jint;
using Jint.Native;
using Jint.Runtime;
using Jint.Runtime.Modules;

// Runs the JavaScript control core on one dedicated thread. Everything that
// touches the engine is queued here, so the core stays single threaded as in Node.
public sealed class ScriptHost : IDisposable {
  sealed class Timer { public int Id; public long Due; public long Interval; public long Order; }
  readonly object gate = new object();
  readonly Queue<Action> queue = new Queue<Action>();
  readonly Dictionary<int, Timer> timers = new Dictionary<int, Timer>();
  readonly System.Collections.Concurrent.ConcurrentDictionary<int, Process> children = new System.Collections.Concurrent.ConcurrentDictionary<int, Process>();
  readonly Func<string, string> assets;
  readonly Stopwatch clock = Stopwatch.StartNew();
  readonly Thread thread;
  Engine engine;
  JsValue fireTimer, fireChild;
  long timerOrder;
  int nextChild;
  volatile bool stopped;

  public event Action<string, string> Message;
  public event Action<string> Logged;
  public event Action<Exception> Failed;

  public ScriptHost(Func<string, string> assets, string entry) {
    this.assets = assets;
    Post(delegate { Boot(entry); });
    thread = new Thread(Loop, 4 * 1024 * 1024);
    thread.IsBackground = true;
    thread.Name = "Redline core";
    thread.Start();
  }

  void Boot(string entry) {
    engine = new Engine(delegate(Options options) {
      options.EnableModules(new Loader(assets));
      options.CatchClrExceptions();
      options.LimitRecursion(2000);
    });
    engine.SetValue("__host", new Api(this));
    engine.Modules.Import("app:/src/host/runtime.mjs");
    fireTimer = engine.GetValue("__timer");
    fireChild = engine.GetValue("__child");
    engine.Modules.Import(entry);
  }

  void Loop() {
    while (!stopped) {
      Action work = null;
      Timer due = null;
      lock (gate) {
        while (!stopped && work == null && due == null) {
          if (queue.Count > 0) { work = queue.Dequeue(); break; }
          Timer first = null;
          foreach (Timer t in timers.Values)
            if (first == null || t.Due < first.Due || (t.Due == first.Due && t.Order < first.Order)) first = t;
          if (first == null) Monitor.Wait(gate);
          else {
            long wait = first.Due - clock.ElapsedMilliseconds;
            if (wait > 0) Monitor.Wait(gate, (int)Math.Min(wait, int.MaxValue));
            else {
              due = first;
              if (first.Interval < 0) timers.Remove(first.Id);
              else { first.Due = clock.ElapsedMilliseconds + Math.Max(1, first.Interval); first.Order = ++timerOrder; }
            }
          }
        }
      }
      if (stopped) break;
      try {
        if (due != null) engine.Invoke(fireTimer, due.Id);
        else work();
        if (engine != null) engine.Advanced.ProcessTasks();
      } catch (Exception e) {
        Action<Exception> handler = Failed;
        if (handler != null) handler(e);
      }
    }
  }

  public void Post(Action action) {
    lock (gate) { queue.Enqueue(action); Monitor.Pulse(gate); }
  }

  // Calls a global function of the core; results come back through Message.
  public void Call(string function, params object[] args) {
    Post(delegate { engine.Invoke(function, args); });
  }

  public void Dispose() {
    stopped = true;
    lock (gate) Monitor.PulseAll(gate);
    foreach (Process child in children.Values.ToArray()) try { child.Kill(); } catch { }
  }

  sealed class Loader : ModuleLoader {
    static readonly Dictionary<string, string> Builtins = new Dictionary<string, string> {
      { "node:fs", "export { fs as default } from 'app:/src/host/runtime.mjs';" },
      { "node:path", "export { path as default } from 'app:/src/host/runtime.mjs';" },
      { "node:crypto", "export { crypto as default } from 'app:/src/host/runtime.mjs';" },
      { "node:events", "export { EventEmitter } from 'app:/src/host/runtime.mjs';" },
      { "node:child_process", "export { spawn } from 'app:/src/host/runtime.mjs'; export const execFileSync = () => { throw Error('unavailable'); };" },
      { "node:readline", "export { createInterface } from 'app:/src/host/runtime.mjs';" },
      { "node:http", "export default {};" },
      { "node:url", "export const fileURLToPath = (p) => p;" },
      { "node:test", "export { test as default } from 'app:/tests/host/node-test.mjs';" },
      { "node:assert/strict", "export { assert as default } from 'app:/tests/host/node-test.mjs';" }
    };
    readonly Func<string, string> assets;
    public Loader(Func<string, string> assets) { this.assets = assets; }
    public override ResolvedSpecifier Resolve(string referencing, ModuleRequest request) {
      string key = request.get_Specifier();
      if (key.StartsWith(".") && referencing != null) {
        List<string> parts = referencing.Substring(0, referencing.LastIndexOf('/')).Split('/').ToList();
        foreach (string part in key.Split('/')) {
          if (part == "..") parts.RemoveAt(parts.Count - 1);
          else if (part != ".") parts.Add(part);
        }
        key = string.Join("/", parts);
      }
      return new ResolvedSpecifier(request, key, null, SpecifierType.Bare);
    }
    protected override string LoadModuleContents(Engine engine, ResolvedSpecifier resolved) {
      string source;
      if (Builtins.TryGetValue(resolved.get_Key(), out source)) return source;
      source = assets(resolved.get_Key().Substring(5));
      if (source == null) throw new FileNotFoundException("Missing module " + resolved.get_Key());
      return source.Replace("import.meta.url", "\"" + resolved.get_Key() + "\"");
    }
  }

  // Members of this class are the complete native surface visible to the core.
  public sealed class Api {
    readonly ScriptHost host;
    internal Api(ScriptHost host) { this.host = host; }
    public void SetTimer(int id, double ms, bool repeat) {
      lock (host.gate) {
        host.timers[id] = new Timer {
          Id = id, Due = host.clock.ElapsedMilliseconds + (long)ms,
          Interval = repeat ? (long)ms : -1, Order = ++host.timerOrder
        };
      }
    }
    public void ClearTimer(int id) { lock (host.gate) host.timers.Remove(id); }
    public void Log(string text) { Action<string> h = host.Logged; if (h != null) h(text); }
    public void Emit(string kind, string payload) { Action<string, string> h = host.Message; if (h != null) h(kind, payload); }
    public string GetEnv(string name) { return Environment.GetEnvironmentVariable(name); }
    public void SetEnv(string name, string value) { Environment.SetEnvironmentVariable(name, value); }
    public string Cwd() { return Environment.CurrentDirectory.Replace('\\', '/'); }
    public string Uuid() { return Guid.NewGuid().ToString(); }
    public string ReadText(string file) {
      if (file.StartsWith("app:/")) {
        string asset = host.assets(file.Substring(5));
        if (asset == null) throw new FileNotFoundException(file);
        return asset;
      }
      return File.ReadAllText(file, Encoding.UTF8);
    }
    public void WriteText(string file, string text) { File.WriteAllText(file, text, new UTF8Encoding(false)); }
    public void AppendText(string file, string text) { File.AppendAllText(file, text, new UTF8Encoding(false)); }
    public bool Exists(string file) { return File.Exists(file) || Directory.Exists(file); }
    public void MakeDirectory(string folder) { Directory.CreateDirectory(folder); }
    // File.Replace keeps the old settings intact if the write is interrupted.
    public void Rename(string from, string to) {
      if (File.Exists(to)) File.Replace(from, to, null); else File.Move(from, to);
    }
    public void Remove(string file, bool recursive, bool force) {
      if (Directory.Exists(file)) Directory.Delete(file, recursive);
      else if (File.Exists(file)) File.Delete(file);
      else if (!force) throw new FileNotFoundException(file);
    }
    public int Spawn(string file, string args) {
      if (host.ChildMode == "--bridge" && Environment.GetEnvironmentVariable("REDLINE_NO_HARDWARE") == "1")
        throw new InvalidOperationException("当前测试环境禁止真实硬件通信");
      return host.StartChild(file, args);
    }
    public void WriteChild(int id, string line) {
      Process child;
      if (host.children.TryGetValue(id, out child)) try {
        // The writer would use the console code page; the bridge expects UTF-8.
        byte[] bytes = Encoding.UTF8.GetBytes(line);
        child.StandardInput.BaseStream.Write(bytes, 0, bytes.Length);
        child.StandardInput.BaseStream.Flush();
      } catch (IOException) { } catch (InvalidOperationException) { }
    }
    public void KillChild(int id) {
      Process child;
      if (host.children.TryGetValue(id, out child)) try { child.Kill(); } catch { }
    }
  }

  void Child(int id, string kind, string data) {
    Post(delegate { engine.Invoke(fireChild, id, kind, data); });
  }

  // The hardware bridge is this same executable in a separate process, so a
  // driver call that hangs can be terminated without losing the application.
  // Tests replace this with an echo that has no hardware code behind it.
  public string ChildMode = "--bridge";
  internal int StartChild(string file, string args) {
    int id = ++nextChild;
    ProcessStartInfo info = new ProcessStartInfo(Assembly.GetEntryAssembly().Location, ChildMode);
    info.UseShellExecute = false;
    info.CreateNoWindow = true;
    info.RedirectStandardInput = info.RedirectStandardOutput = info.RedirectStandardError = true;
    info.StandardOutputEncoding = new UTF8Encoding(false);
    Process child = new Process { StartInfo = info, EnableRaisingEvents = true };
    child.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Child(id, "line", e.Data); };
    child.ErrorDataReceived += delegate { };
    child.Exited += delegate { Process gone; children.TryRemove(id, out gone); Child(id, "exit", "0"); };
    children[id] = child;
    child.Start();
    child.BeginOutputReadLine();
    child.BeginErrorReadLine();
    return id;
  }
}
