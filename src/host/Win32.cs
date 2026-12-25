using System;
using System.Drawing;
using System.Runtime.InteropServices;

static class Win32 {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Margins { public int Left, Right, Top, Bottom; }
  [DllImport("user32.dll")] public static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);
  [DllImport("user32.dll")] public static extern bool UnregisterHotKey(IntPtr window, int id);
  [DllImport("user32.dll")] public static extern int GetDpiForWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int index, int dpi);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int w, int h, uint flags);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
  [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr window, ref Margins margins);
  public static float Scale(IntPtr window) { return GetDpiForWindow(window) / 96f; }
  public static void Decorate(IntPtr window, bool dark) {
    int value = dark ? 1 : 0, round = 2;
    DwmSetWindowAttribute(window, 20, ref value, 4);
    DwmSetWindowAttribute(window, 33, ref round, 4);
    Margins margins = new Margins { Top = 1 };
    DwmExtendFrameIntoClientArea(window, ref margins);
  }
}
