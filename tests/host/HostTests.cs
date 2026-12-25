using System;
using System.IO;
using System.Threading;

// Runs the simulated core tests inside the script host that ships in the app.
public static class HostTests {
  public static int Main(string[] args) {
    Environment.SetEnvironmentVariable("REDLINE_NO_HARDWARE", "1");
    // Package versions differ from the referenced ones; resolve by simple name.
    AppDomain.CurrentDomain.AssemblyResolve += delegate(object s, ResolveEventArgs e) {
      string file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, new System.Reflection.AssemblyName(e.Name).Name + ".dll");
      return File.Exists(file) ? System.Reflection.Assembly.LoadFrom(file) : null;
    };
    if (args[0] == "--echo") { DirectMonitorBridge.Serve(Echo); return 0; }
    return Run(args);
  }
  // Stands in for the hardware: same pipes, no monitor access.
  static object Echo(System.Collections.Generic.Dictionary<string, object> command) {
    if ((string)command["action"] == "exit") Environment.Exit(0);
    if ((string)command["action"] == "fail") throw new Exception("模拟失败");
    return command["text"];
  }
  static int Run(string[] args) {
    StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new System.Text.UTF8Encoding(false)) { AutoFlush = true };
    Console.SetOut(output);
    int code = 1;
    ManualResetEvent done = new ManualResetEvent(false);
    string root = Environment.CurrentDirectory;
    using (ScriptHost host = new ScriptHost(delegate(string p) {
      string file = Path.Combine(root, p);
      return File.Exists(file) ? File.ReadAllText(file) : null;
    }, "app:/tests/host/" + args[0]) { ChildMode = "--echo" }) {
      host.Logged += Console.WriteLine;
      host.Failed += delegate(Exception e) { Console.WriteLine("HOST ERROR " + e); done.Set(); };
      host.Message += delegate(string kind, string payload) { code = int.Parse(payload); done.Set(); };
      if (!done.WaitOne(45000)) Console.WriteLine("Timed out");
    }
    return code;
  }
}
