using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

sealed class Shell : ApplicationContext {
  const int ReleaseAfter = 30000;
  const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
  public readonly bool Simulated;
  public readonly Icon AppIcon;
  public bool Dark = true, Exiting;
  readonly string data;
  readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
  readonly Sink sink;
  readonly NotifyIcon tray;
  readonly ScriptHost core;
  readonly System.Windows.Forms.Timer release = new System.Windows.Forms.Timer { Interval = ReleaseAfter };
  readonly ManualResetEvent closed = new ManualResetEvent(false);
  readonly RegisteredWaitHandle activation;
  WebWindow main, quick;
  Task<CoreWebView2Environment> browser;
  string appearance = "dark", navigate;
  bool closeToTray = true, alwaysOnTop, quitting, loaderReady;
  DateTime quickHidden;

  // Receives global hotkeys and gives other threads a way back to this one.
  sealed class Sink : Control {
    public Action<int> Pressed;
    public Sink() { CreateHandle(); }
    protected override void WndProc(ref Message m) {
      if (m.Msg == 0x312 && Pressed != null) Pressed((int)m.WParam);
      base.WndProc(ref m);
    }
  }

  public Shell(string data, bool simulated, bool background, EventWaitHandle activate) {
    this.data = data;
    Simulated = simulated;
    Directory.CreateDirectory(data);
    AppIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    LoadAppearance();
    sink = new Sink();
    sink.Pressed = delegate(int id) { string keys; if (hotkeys.TryGetValue(id, out keys)) core.Call("__hotkey", keys); };

    tray = new NotifyIcon { Icon = AppIcon, Text = simulated ? "Redline Monitor · 模拟模式" : "Redline Monitor", Visible = true };
    ContextMenu menu = new ContextMenu();
    menu.MenuItems.Add("快捷面板", delegate { ShowQuick(); });
    menu.MenuItems.Add("控制中心", delegate { ShowMain(null); }).DefaultItem = true;
    menu.MenuItems.Add("画面快照与撤销", delegate { ShowMain("scenes"); });
    menu.MenuItems.Add("-");
    menu.MenuItems.Add("完全退出", delegate { Quit(); });
    tray.ContextMenu = menu;
    // Hovering the icon starts the page, so the panel is there when clicked.
    tray.MouseMove += delegate { if (!quitting && quick != null && !quick.HasView) { Prepare(quick); Idle(); } };
    tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ToggleQuick(); };
    tray.MouseDoubleClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowMain(null); };

    release.Tick += delegate { release.Stop(); ReleaseBrowser(); };
    SystemEvents.UserPreferenceChanged += delegate { if (appearance == "system") OnUi(ApplyAppearance); };
    // Windows is shutting down: finish the same restore steps as a normal exit.
    SystemEvents.SessionEnding += delegate { quitting = true; core.Call("__close"); closed.WaitOne(4000); };
    activation = ThreadPool.RegisterWaitForSingleObject(activate, delegate { OnUi(delegate { ShowMain(null); }); }, null, -1, false);

    core = new ScriptHost(Program.Text, "app:/src/host/main.mjs");
    core.Message += FromCore;
    core.Failed += delegate(Exception e) { WriteError(e); };
    main = new WebWindow(this, "index.html", false);
    quick = new WebWindow(this, "quick.html", true);
    main.ApplyTheme();
    quick.ApplyTheme();
    main.Size = Scaled(main.Handle, 940, 660);
    main.MinimumSize = Scaled(main.Handle, 720, 520);
    Rectangle area = Screen.PrimaryScreen.WorkingArea;
    main.Location = new Point(area.X + Math.Max(0, (area.Width - main.Width) / 2), area.Y + Math.Max(0, (area.Height - main.Height) / 2));
    core.Call("__start", Path.Combine(data, "data").Replace('\\', '/'), simulated);
    if (!background) ShowMain(null);
  }

  public Size Scaled(IntPtr window, int width, int height) {
    float scale = Win32.Scale(window);
    return new Size((int)(width * scale), (int)(height * scale));
  }
  void OnUi(Action action) { try { sink.BeginInvoke(action); } catch (InvalidOperationException) { } }
  public void WriteError(Exception e) {
    try { File.AppendAllText(Path.Combine(data, "shell-errors.log"), DateTime.Now.ToString("s") + " " + e + Environment.NewLine); } catch (IOException) { }
  }

  // ---- Windows -------------------------------------------------------------
  public Task<CoreWebView2Environment> Browser() {
    if (browser == null) {
      string folder = Path.Combine(Program.Local, "runtime");
      string loader = Path.Combine(folder, "WebView2Loader.dll");
      byte[] bytes = Program.Embedded("native/WebView2Loader.dll");
      if (!File.Exists(loader) || new FileInfo(loader).Length != bytes.Length) {
        Directory.CreateDirectory(folder);
        File.WriteAllBytes(loader, bytes);
      }
      // Allowed once per process; the engine itself can start many times.
      if (!loaderReady) CoreWebView2Environment.SetLoaderDllFolderPath(folder);
      loaderReady = true;
      string arguments = "--disable-features=msSmartScreenProtection,OptimizationHints --disable-background-networking --disk-cache-size=1048576";
      string port = Environment.GetEnvironmentVariable("REDLINE_TEST_PORT");
      if (Simulated && !string.IsNullOrEmpty(port)) arguments += " --remote-debugging-port=" + int.Parse(port);
      browser = CoreWebView2Environment.CreateAsync(null, Simulated ? Path.Combine(data, "webview") : Path.Combine(Program.Local, "webview"),
        new CoreWebView2EnvironmentOptions(arguments, "zh-CN"));
    }
    return browser;
  }
  async void Prepare(WebWindow window) {
    IntPtr force = window.Handle;
    try { await window.LoadView(); }
    catch (Exception e) {
      browser = null;
      window.Release();
      WriteError(e);
      if (window == main && !quitting)
        MessageBox.Show("界面组件 WebView2 无法启动。Windows 11 自带该组件；其他系统请从微软官网安装 WebView2 Runtime 后重试。\n\n" + e.Message, "Redline Monitor");
    }
  }
  public void Open(WebWindow window) { Prepare(window); }
  void Viewers() {
    int count = (main.Visible && main.WindowState != FormWindowState.Minimized ? 1 : 0) + (quick.Visible ? 1 : 0);
    core.Call("__viewers", count);
  }
  public void ShowMain(string page) {
    if (quitting) return;
    release.Stop();
    Conceal(quick);
    navigate = page;
    Prepare(main);
    if (main.WindowState == FormWindowState.Minimized) main.WindowState = FormWindowState.Normal;
    main.TopMost = alwaysOnTop && !Simulated;
    main.Show();
    main.Activate();
    main.Economy(false);
    main.FocusView();
    Viewers();
    SendNavigation();
  }
  void SendNavigation() {
    if (!main.Ready) return;
    main.Send(json.Serialize(new { kind = "shown", page = navigate }));
    navigate = null;
  }
  void ToggleQuick() {
    // The click that opens the tray also deactivates the panel first.
    if (quick.Visible || (DateTime.UtcNow - quickHidden).TotalMilliseconds < 250) Conceal(quick);
    else ShowQuick();
  }
  void ShowQuick() {
    if (quitting) return;
    release.Stop();
    Prepare(quick);
    PlaceQuick(quickHeight);
    quick.Show();
    quick.Activate();
    Win32.SetForegroundWindow(quick.Handle);
    quick.Economy(false);
    quick.FocusView();
    Viewers();
    quick.Send("{\"kind\":\"shown\"}");
  }
  int quickHeight = 430;
  void PlaceQuick(int height) {
    Rectangle area = Screen.FromPoint(Cursor.Position).WorkingArea;
    if (!quick.Visible) quick.Location = new Point(area.Right - 10, area.Bottom - 10);
    else area = Screen.FromHandle(quick.Handle).WorkingArea;
    Size size = Scaled(quick.Handle, 348, height);
    int gap = Scaled(quick.Handle, 12, 0).Width;
    size.Height = Math.Min(size.Height, area.Height - 2 * gap);
    quick.Bounds = new Rectangle(area.Right - size.Width - gap, area.Bottom - size.Height - gap, size.Width, size.Height);
  }
  public void Conceal(WebWindow window) {
    if (window == null || !window.Visible) return;
    if (window == quick) quickHidden = DateTime.UtcNow;
    window.Hide();
    window.Economy(true);
    Viewers();
    Idle();
  }
  void Idle() { if (!main.Visible && !quick.Visible) { release.Stop(); release.Start(); } }
  public void Closing(WebWindow window) {
    if (window == main && !closeToTray) Quit(); else Conceal(window);
  }
  void ReleaseBrowser() {
    if (main.Visible || quick.Visible) return;
    main.Release();
    quick.Release();
    browser = null;
    // Return the memory that drawing the interface needed; nothing is running now.
    GC.Collect(2, GCCollectionMode.Forced, true, true);
    GC.WaitForPendingFinalizers();
    GC.Collect();
  }

  // ---- Page messages -------------------------------------------------------
  public void Received(WebWindow window, string text) {
    Dictionary<string, object> message = json.Deserialize<Dictionary<string, object>>(text);
    string kind = (string)message["kind"];
    if (kind == "request")
      core.Call("__request", window == main ? "main" : "quick", Convert.ToDouble(message["id"]), (string)message["route"], json.Serialize(message["data"]));
    else if (kind == "ready") {
      window.PageReady();
      window.Send(json.Serialize(new { kind = "appearance", value = appearance }));
      if (window == main) SendNavigation(); else if (quick.Visible) quick.Send("{\"kind\":\"shown\"}");
    }
    else if (kind == "height" && window == quick) { quickHeight = Math.Max(200, Math.Min(900, Convert.ToInt32(message["value"]))); PlaceQuick(quickHeight); }
    else if (kind == "appearance") SaveAppearance((string)message["value"]);
    else if (kind == "save") SaveFile((string)message["name"], (string)message["text"]);
    else if (kind == "window") {
      switch ((string)message["action"]) {
        case "close": if (window == main) main.Close(); else Conceal(quick); break;
        case "minimize": main.WindowState = FormWindowState.Minimized; Viewers(); break;
        case "maximize": main.WindowState = main.WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized; break;
        case "quick": ShowQuick(); break;
        case "main": ShowMain(null); break;
        case "scenes": ShowMain("scenes"); break;
        case "quit": Quit(); break;
      }
    }
  }
  void SaveFile(string name, string text) {
    using (SaveFileDialog dialog = new SaveFileDialog { FileName = Path.GetFileName(name), Filter = "JSON|*.json" })
      if (dialog.ShowDialog(main) == DialogResult.OK) File.WriteAllText(dialog.FileName, text, new UTF8Encoding(false));
  }

  // ---- Core messages -------------------------------------------------------
  void FromCore(string kind, string payload) {
    if (kind == "closed") { closed.Set(); OnUi(Finish); return; }
    OnUi(delegate {
      if (kind == "state") {
        string message = "{\"kind\":\"state\",\"state\":" + payload + "}";
        main.Send(message);
        quick.Send(message);
      } else if (kind == "reply") {
        WebWindow target = payload.StartsWith("{\"client\":\"main\"") ? main : quick;
        target.Send("{\"kind\":\"reply\"," + payload.Substring(1));
      } else if (kind == "settings") {
        IDictionary settings = json.Deserialize<Dictionary<string, object>>(payload);
        closeToTray = !settings.Contains("closeToTray") || !Equals(settings["closeToTray"], false);
        // Points an entry made by an earlier version at this file.
        if (!Simulated && settings.Contains("runAtStartup") && Equals(settings["runAtStartup"], true)) RunAtStartup(true);
        alwaysOnTop = settings.Contains("alwaysOnTop") && Equals(settings["alwaysOnTop"], true);
      } else if (kind == "setting") {
        IDictionary setting = json.Deserialize<Dictionary<string, object>>(payload);
        bool value = (bool)setting["value"];
        if ((string)setting["key"] == "closeToTray") closeToTray = value;
        if (Simulated) return;
        if ((string)setting["key"] == "alwaysOnTop") { alwaysOnTop = value; main.TopMost = value; }
        if ((string)setting["key"] == "runAtStartup") RunAtStartup(value);
      } else if (kind == "hotkeys") RegisterHotkeys(json.Deserialize<string[]>(payload));
    });
  }
  static void RunAtStartup(bool enable) {
    using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey)) {
      key.DeleteValue("electron.app.Redline Monitor", false);
      if (enable) key.SetValue("Redline Monitor", "\"" + Application.ExecutablePath + "\" --background");
      else key.DeleteValue("Redline Monitor", false);
    }
  }

  readonly Dictionary<int, string> hotkeys = new Dictionary<int, string>();
  void RegisterHotkeys(string[] custom) {
    foreach (int id in hotkeys.Keys) Win32.UnregisterHotKey(sink.Handle, id);
    hotkeys.Clear();
    if (Simulated) return;
    List<string> all = new List<string>(custom);
    foreach (string fixedKey in new[] { "Ctrl+Alt+Up", "Ctrl+Alt+Down" }) if (!all.Contains(fixedKey)) all.Add(fixedKey);
    int next = 1;
    foreach (string keys in all) {
      uint modifiers, key;
      if (Hotkey.Parse(keys, out modifiers, out key) && Win32.RegisterHotKey(sink.Handle, next, modifiers, key)) hotkeys[next++] = keys;
      else core.Call("__hotkeyFailed", keys);
    }
  }

  // ---- Appearance ----------------------------------------------------------
  string AppearanceFile { get { return Path.Combine(data, "appearance.json"); } }
  public Color Background { get { return Dark ? Color.FromArgb(0x1b, 0x1c, 0x1f) : Color.FromArgb(0xe9, 0xea, 0xec); } }
  void LoadAppearance() {
    try { appearance = (string)json.Deserialize<Dictionary<string, object>>(File.ReadAllText(AppearanceFile))["appearance"]; } catch (Exception) { }
    Dark = IsDark();
  }
  bool IsDark() {
    if (appearance != "system") return appearance != "light";
    object light = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
    return !Equals(light, 1);
  }
  void SaveAppearance(string value) {
    if (value != "dark" && value != "light" && value != "system") return;
    appearance = value;
    File.WriteAllText(AppearanceFile, json.Serialize(new { appearance = value }));
    ApplyAppearance();
  }
  void ApplyAppearance() {
    Dark = IsDark();
    string message = json.Serialize(new { kind = "appearance", value = appearance });
    foreach (WebWindow window in new[] { main, quick }) { window.ApplyTheme(); window.Send(message); }
  }

  // ---- Exit ----------------------------------------------------------------
  void Quit() {
    if (quitting) return;
    quitting = true;
    main.Hide();
    quick.Hide();
    // Waits for running writes and restores; the core reports back when done.
    core.Call("__close");
    System.Windows.Forms.Timer limit = new System.Windows.Forms.Timer { Interval = 30000 };
    limit.Tick += delegate { limit.Stop(); Finish(); };
    limit.Start();
  }
  void Finish() {
    if (Exiting) return;
    Exiting = true;
    foreach (int id in hotkeys.Keys) Win32.UnregisterHotKey(sink.Handle, id);
    activation.Unregister(null);
    tray.Visible = false;
    tray.Dispose();
    main.Release();
    quick.Release();
    core.Dispose();
    ExitThread();
  }
}

static class Hotkey {
  public static bool Parse(string text, out uint modifiers, out uint key) {
    modifiers = 0;
    key = 0;
    foreach (string raw in text.Split('+')) {
      string part = raw.Trim().ToLowerInvariant();
      if (part == "ctrl" || part == "control" || part == "commandorcontrol") modifiers |= 2;
      else if (part == "alt") modifiers |= 1;
      else if (part == "shift") modifiers |= 4;
      else if (part == "win" || part == "super" || part == "meta") modifiers |= 8;
      else if (part.Length == 1 && char.IsLetterOrDigit(part[0]) && part[0] < 128) key = char.ToUpperInvariant(part[0]);
      else {
        string name = part == "pageup" ? "prior" : part == "pagedown" ? "next" : part == "esc" ? "escape" : part == "plus" ? "oemplus" : part;
        Keys parsed;
        if (key != 0 || !Enum.TryParse(name, true, out parsed) || (int)parsed > 255) return false;
        key = (uint)parsed;
      }
    }
    // A bare letter would swallow normal typing in every other program.
    return key != 0 && (modifiers != 0 || (key >= 0x70 && key <= 0x87));
  }
}
