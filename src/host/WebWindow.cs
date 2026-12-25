using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// A frameless window hosting one page. The browser control exists only while
// the window is in use; Release() gives all of its processes back to Windows.
sealed class WebWindow : Form {
  const string Origin = "https://redline.app/";
  public readonly string Page;
  readonly Shell shell;
  readonly bool panel;
  WebView2 view;
  bool loading;
  public bool Ready { get; private set; }

  public WebWindow(Shell shell, string page, bool panel) {
    this.shell = shell;
    this.panel = panel;
    Page = page;
    Text = (panel ? "Redline 快捷面板" : "Redline Monitor") + (shell.Simulated ? " · 模拟模式" : "");
    Icon = shell.AppIcon;
    AutoScaleMode = AutoScaleMode.None;
    StartPosition = FormStartPosition.Manual;
    if (panel) {
      ShowInTaskbar = false;
      TopMost = true;
      FormBorderStyle = FormBorderStyle.None;
    }
  }
  public bool HasView { get { return view != null; } }

  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    Win32.Decorate(Handle, shell.Dark);
    // Re-evaluates the frame now that WM_NCCALCSIZE removes the title bar.
    Win32.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x27);
  }
  public void ApplyTheme() {
    BackColor = shell.Background;
    if (IsHandleCreated) Win32.Decorate(Handle, shell.Dark);
    if (view != null) view.DefaultBackgroundColor = shell.Background;
  }
  // Keeps the native resize borders, shadow and snapping, drops the title bar.
  protected override void WndProc(ref Message m) {
    if (!panel && m.Msg == 0x83 && m.WParam != IntPtr.Zero) {
      Win32.Rect before = (Win32.Rect)Marshal.PtrToStructure(m.LParam, typeof(Win32.Rect));
      base.WndProc(ref m);
      Win32.Rect after = (Win32.Rect)Marshal.PtrToStructure(m.LParam, typeof(Win32.Rect));
      int dpi = Win32.GetDpiForWindow(Handle);
      after.Top = before.Top + (WindowState == FormWindowState.Maximized ? Win32.GetSystemMetricsForDpi(33, dpi) + Win32.GetSystemMetricsForDpi(92, dpi) : 0);
      Marshal.StructureToPtr(after, m.LParam, false);
      m.Result = IntPtr.Zero;
      return;
    }
    if (m.Msg == 0x2E0 && !panel) {
      Win32.Rect r = (Win32.Rect)Marshal.PtrToStructure(m.LParam, typeof(Win32.Rect));
      MinimumSize = shell.Scaled(Handle, 720, 520);
      Win32.SetWindowPos(Handle, IntPtr.Zero, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, 0x14);
      return;
    }
    base.WndProc(ref m);
  }

  public async Task LoadView() {
    if (view != null || loading) return;
    loading = true;
    try {
      CoreWebView2Environment environment = await shell.Browser();
      WebView2 control = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = shell.Background };
      Controls.Add(control);
      view = control;
      await control.EnsureCoreWebView2Async(environment);
      CoreWebView2 core = control.CoreWebView2;
      CoreWebView2Settings settings = core.Settings;
      settings.AreDefaultContextMenusEnabled = false;
      settings.AreDevToolsEnabled = false;
      settings.AreBrowserAcceleratorKeysEnabled = false;
      settings.AreHostObjectsAllowed = false;
      settings.IsStatusBarEnabled = false;
      settings.IsZoomControlEnabled = false;
      settings.IsPinchZoomEnabled = false;
      settings.IsSwipeNavigationEnabled = false;
      settings.IsGeneralAutofillEnabled = false;
      settings.IsPasswordAutosaveEnabled = false;
      settings.IsNonClientRegionSupportEnabled = true;
      core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
      core.WebResourceRequested += Serve;
      core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) { if (!e.Uri.StartsWith(Origin)) e.Cancel = true; };
      core.NewWindowRequested += delegate(object s, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
      core.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e) { e.State = CoreWebView2PermissionState.Deny; };
      core.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e) {
        shell.WriteError(new Exception(Page + " " + e.ProcessFailedKind + " " + e.Reason + " " + e.ExitCode.ToString("X")));
        if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
          BeginInvoke(new Action(Reload));
      };
      core.WebMessageReceived += delegate(object s, CoreWebView2WebMessageReceivedEventArgs e) {
        if (e.Source.StartsWith(Origin)) shell.Received(this, e.TryGetWebMessageAsString());
      };
      core.Navigate(Origin + Page);
    } finally { loading = false; }
  }
  void Reload() { bool visible = Visible; Release(); if (visible) shell.Open(this); }

  void Serve(object sender, CoreWebView2WebResourceRequestedEventArgs e) {
    CoreWebView2Environment environment = view.CoreWebView2.Environment;
    byte[] bytes = e.Request.Uri.StartsWith(Origin) ? Program.Embedded("public/" + e.Request.Uri.Substring(Origin.Length).Split('?')[0]) : null;
    if (bytes == null) { e.Response = environment.CreateWebResourceResponse(null, 404, "Not found", ""); return; }
    string type = e.Request.Uri.EndsWith(".css") ? "text/css" : e.Request.Uri.EndsWith(".js") ? "text/javascript" : "text/html";
    e.Response = environment.CreateWebResourceResponse(new MemoryStream(bytes), 200, "OK",
      "Content-Type: " + type + "; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n" +
      "Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  }
  public void Send(string json) { if (Ready && view != null && view.CoreWebView2 != null) view.CoreWebView2.PostWebMessageAsJson(json); }
  public void PageReady() { Ready = true; }
  public void FocusView() { if (view != null) view.Focus(); }
  public void Economy(bool on) {
    if (view != null && view.CoreWebView2 != null)
      view.CoreWebView2.MemoryUsageTargetLevel = on ? CoreWebView2MemoryUsageTargetLevel.Low : CoreWebView2MemoryUsageTargetLevel.Normal;
  }
  public void Release() {
    Ready = false;
    if (view == null) return;
    WebView2 old = view;
    view = null;
    Controls.Remove(old);
    old.Dispose();
  }
  protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); if (panel) shell.Conceal(this); }
  protected override void OnResize(EventArgs e) { base.OnResize(e); if (!panel && view != null) Economy(WindowState == FormWindowState.Minimized); }
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (!shell.Exiting) { e.Cancel = true; shell.Closing(this); }
    base.OnFormClosing(e);
  }
}
