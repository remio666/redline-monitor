using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Redline Monitor")]
[assembly: AssemblyProduct("Redline Monitor")]

public static class Program {
  static readonly Dictionary<string, Assembly> loaded = new Dictionary<string, Assembly>();
  public static readonly string Local = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Redline Monitor");

  [STAThread]
  public static int Main(string[] args) {
    bool noHardware = Environment.GetEnvironmentVariable("REDLINE_NO_HARDWARE") == "1";
    if (Array.IndexOf(args, "--bridge") >= 0) {
      if (noHardware) return 3;
      Thread bridge = new Thread(DirectMonitorBridge.Main);
      bridge.Start();
      bridge.Join();
      return 0;
    }
    bool simulate = Array.IndexOf(args, "--simulate") >= 0;
    // Without --simulate a prohibited environment must never fall through to hardware.
    if (simulate) Environment.SetEnvironmentVariable("REDLINE_NO_HARDWARE", "1");
    AppDomain.CurrentDomain.AssemblyResolve += Resolve;
    return Run(simulate, Array.IndexOf(args, "--background") >= 0);
  }

  static int Run(bool simulate, bool background) {
    // The Electron edition uses the same settings and monitors; never run both.
    if (!simulate && System.Diagnostics.Process.GetProcessesByName("Redline Monitor").Length > 0) {
      MessageBox.Show("旧版 Redline Monitor 还在运行。请先在托盘图标上选择“完全退出”，再打开新版。", "Redline Monitor");
      return 1;
    }
    string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Redline Monitor");
    if (simulate) {
      string custom = Environment.GetEnvironmentVariable("REDLINE_SIMULATION_DATA");
      data = string.IsNullOrEmpty(custom) ? Path.Combine(data, "simulation") : Path.GetFullPath(custom);
    }
    string key;
    using (SHA256 sha = SHA256.Create())
      key = "Redline-" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(data.ToLowerInvariant())), 0, 8).Replace("-", "");
    bool first;
    using (EventWaitHandle activate = new EventWaitHandle(false, EventResetMode.AutoReset, key, out first)) {
      if (!first) { activate.Set(); return 0; }
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new Shell(data, simulate, background, activate));
      return 0;
    }
  }

  // Libraries and interface files are embedded and compressed: one file to ship.
  public static byte[] Embedded(string name) {
    using (Stream raw = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) {
      if (raw == null) return null;
      using (DeflateStream inflate = new DeflateStream(raw, CompressionMode.Decompress))
      using (MemoryStream memory = new MemoryStream()) {
        inflate.CopyTo(memory);
        return memory.ToArray();
      }
    }
  }
  public static string Text(string name) {
    byte[] bytes = Embedded(name);
    return bytes == null ? null : Encoding.UTF8.GetString(bytes);
  }
  static Assembly Resolve(object sender, ResolveEventArgs e) {
    string name = new AssemblyName(e.Name).Name;
    lock (loaded) {
      Assembly assembly;
      if (loaded.TryGetValue(name, out assembly)) return assembly;
      byte[] bytes = Embedded("lib/" + name + ".dll");
      assembly = bytes == null ? null : Assembly.Load(bytes);
      loaded[name] = assembly;
      return assembly;
    }
  }
}
