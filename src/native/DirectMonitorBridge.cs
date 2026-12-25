using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

// Windows/NVAPI interoperability; no G-MENU assembly is loaded by this process.
public static class DirectMonitorBridge {
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left,top,right,bottom; }
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct MonitorInfo {public int size;public Rect bounds,work;public uint flags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)]public string device;}
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct PhysicalMonitor {public IntPtr handle;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)]public string description;}
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct DisplayDevice {public int size;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)]public string name;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)]public string description;public uint flags;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)]public string id;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=128)]public string key;}
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct DevMode {
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)]public string device;public ushort specVersion,driverVersion,size,extra;public uint fields;public int x,y;public uint orientation,fixedOutput;
  public short color,duplex,yResolution,ttOption,collate;[MarshalAs(UnmanagedType.ByValTStr,SizeConst=32)]public string form;public ushort logPixels;public uint bits,width,height,flags,frequency,icmMethod,icmIntent,mediaType,ditherType,reserved1,reserved2,panningWidth,panningHeight;
 }
 [StructLayout(LayoutKind.Sequential)]struct LastInput {public uint size,tick;}
 delegate bool MonitorEnum(IntPtr monitor,IntPtr dc,ref Rect rect,IntPtr data);
 [DllImport("user32.dll")]static extern bool EnumDisplayMonitors(IntPtr dc,IntPtr clip,MonitorEnum callback,IntPtr data);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern bool GetMonitorInfo(IntPtr monitor,ref MonitorInfo info);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern bool EnumDisplayDevices(string name,uint index,ref DisplayDevice d,uint flags);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern bool EnumDisplaySettingsEx(string name,int index,ref DevMode mode,uint flags);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int ChangeDisplaySettingsEx(string name,ref DevMode mode,IntPtr window,uint flags,IntPtr param);
 [DllImport("dxva2.dll",SetLastError=true)]static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr monitor,out uint count);
 [DllImport("dxva2.dll",SetLastError=true)]static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr monitor,uint count,[Out]PhysicalMonitor[] physical);
 [DllImport("dxva2.dll",SetLastError=true)]static extern bool DestroyPhysicalMonitor(IntPtr monitor);
 [DllImport("dxva2.dll",SetLastError=true)]static extern bool GetCapabilitiesStringLength(IntPtr monitor,out uint length);
 [DllImport("dxva2.dll",CharSet=CharSet.Ansi,SetLastError=true)]static extern bool CapabilitiesRequestAndCapabilitiesReply(IntPtr monitor,StringBuilder text,uint length);
 [DllImport("dxva2.dll",SetLastError=true)]static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr monitor,byte code,out uint type,out uint value,out uint max);
 [DllImport("dxva2.dll",SetLastError=true)]static extern bool SetVCPFeature(IntPtr monitor,byte code,uint value);
 [DllImport("user32.dll")]static extern bool GetLastInputInfo(ref LastInput info);
 [DllImport("user32.dll")]static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr window,StringBuilder text,int max);
 [DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr window);
 [DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr window,out Rect rect);
 [DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr window,IntPtr after,int x,int y,int width,int height,uint flags);
 [DllImport("user32.dll")]static extern bool ShowWindow(IntPtr window,int command);
 delegate bool WindowEnum(IntPtr window,IntPtr data);
 [DllImport("user32.dll")]static extern bool EnumWindows(WindowEnum callback,IntPtr data);
 [DllImport("gdi32.dll",CharSet=CharSet.Unicode)]static extern IntPtr CreateDC(string driver,string device,string output,IntPtr data);
 [DllImport("gdi32.dll")]static extern bool DeleteDC(IntPtr dc);
 [DllImport("gdi32.dll")]static extern bool GetDeviceGammaRamp(IntPtr dc,[Out]ushort[] ramp);
 [DllImport("gdi32.dll")]static extern bool SetDeviceGammaRamp(IntPtr dc,ushort[] ramp);
 class Target {public string id,device,description,interfaceId,model,serial,manufacturer;public IntPtr handle;public Rect work;public bool primary;}
 static List<Target> targets=new List<Target>();
 static JavaScriptSerializer json=new JavaScriptSerializer(){MaxJsonLength=4*1024*1024};
 static int Num(Dictionary<string,object> c,string key,int fallback){return c.ContainsKey(key)?Convert.ToInt32(c[key]):fallback;}
 static string Str(Dictionary<string,object> c,string key,string fallback){return c.ContainsKey(key)?Convert.ToString(c[key]):fallback;}
 static DevMode Mode(string device,int index){var m=new DevMode();m.size=(ushort)Marshal.SizeOf(m);if(!EnumDisplaySettingsEx(device,index,ref m,0))throw new Exception("Display mode unavailable");return m;}
 static string ModeName(DevMode m){return m.width+"x"+m.height+"-"+m.frequency+"Hz";}
 static string EdidText(byte[] data,int tag){if(data==null||data.Length<128)return "";for(int off=54;off<=108;off+=18)if(data[off]==0&&data[off+1]==0&&data[off+3]==tag)return Encoding.ASCII.GetString(data,off+5,13).Trim('\0','\n','\r',' ');return "";}
 static void Identify(Target target){
  DisplayDevice d=new DisplayDevice();bool found=false;for(uint index=0;index<32;index++){var candidate=new DisplayDevice();candidate.size=Marshal.SizeOf(candidate);if(!EnumDisplayDevices(target.device,index,ref candidate,1))break;if((candidate.flags&1)==0)continue;d=candidate;found=true;break;}if(!found)return;target.interfaceId=d.id;
  try{var parts=d.id.Split('#');if(parts.Length<3)return;using(var key=Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Enum\DISPLAY\"+parts[1]+"\\"+parts[2]+@"\Device Parameters")){
   var edid=key==null?null:key.GetValue("EDID") as byte[];if(edid==null)return;target.model=EdidText(edid,0xfc);target.serial=EdidText(edid,0xff);int p=(edid[8]<<8)|edid[9];target.manufacturer=""+(char)(64+((p>>10)&31))+(char)(64+((p>>5)&31))+(char)(64+(p&31));
  }}catch{}
 }
 static object List(){foreach(var t in targets)if(t.handle!=IntPtr.Zero)DestroyPhysicalMonitor(t.handle);targets.Clear();NvI2c.ResetRoutes();
  EnumDisplayMonitors(IntPtr.Zero,IntPtr.Zero,delegate(IntPtr monitor,IntPtr dc,ref Rect rect,IntPtr data){
   var info=new MonitorInfo();info.size=Marshal.SizeOf(info);if(!GetMonitorInfo(monitor,ref info))return true;uint count;
   if(GetNumberOfPhysicalMonitorsFromHMONITOR(monitor,out count)&&count>0&&count<32){var physical=new PhysicalMonitor[count];if(GetPhysicalMonitorsFromHMONITOR(monitor,count,physical)){for(int i=0;i<count;i++){var t=new Target(){device=info.device,handle=physical[i].handle,description=physical[i].description,work=info.work,primary=(info.flags&1)!=0};Identify(t);t.id=(t.interfaceId??info.device)+"/"+i;targets.Add(t);}return true;}}
   var fallback=new Target(){device=info.device,handle=IntPtr.Zero,description=info.device,work=info.work,primary=(info.flags&1)!=0};Identify(fallback);fallback.id=(fallback.interfaceId??info.device)+"/0";targets.Add(fallback);return true;
  },IntPtr.Zero);
  return new {code=0,backend="windows-native",devices=targets.Select((t,i)=>new {index=i,id=t.id,device=t.device,description=t.description,model=t.model,serial=t.serial,manufacturer=t.manufacturer,primary=t.primary,physical=t.handle!=IntPtr.Zero,work=new {left=t.work.left,top=t.work.top,right=t.work.right,bottom=t.work.bottom}}).ToArray()};
 }
 static Target TargetAt(Dictionary<string,object> c){int i=Num(c,"display",-1);if(i<0||i>=targets.Count)throw new Exception("Select a current display identity");var t=targets[i];if(c.ContainsKey("identity")&&Str(c,"identity","")!=t.id)throw new Exception("Display identity changed");var current=new Target(){device=t.device};Identify(current);if(current.interfaceId!=t.interfaceId)throw new Exception("Display connection changed; refresh before writing");return t;}
 static object Run(Dictionary<string,object> c){string action=Str(c,"action","");
  if(action=="list")return List();
  if(action=="idle"){var i=new LastInput();i.size=(uint)Marshal.SizeOf(i);if(!GetLastInputInfo(ref i))throw new Exception("Idle state unavailable");return new {idleSeconds=unchecked((uint)Environment.TickCount-i.tick)/1000};}
  if(action=="foreground"){uint pid;var window=GetForegroundWindow();GetWindowThreadProcessId(window,out pid);string name="";try{name=Process.GetProcessById((int)pid).ProcessName;}catch{}return new {pid=pid,name=name};}
  if(action=="windows"){var windows=new List<object>();EnumWindows(delegate(IntPtr w,IntPtr p){if(!IsWindowVisible(w))return true;var title=new StringBuilder(512);if(GetWindowText(w,title,title.Capacity)==0)return true;uint pid;GetWindowThreadProcessId(w,out pid);string name="";try{name=Process.GetProcessById((int)pid).ProcessName;}catch{}windows.Add(new {handle=w.ToInt64().ToString(),pid=pid,name=name,title=title.ToString()});return true;},IntPtr.Zero);return new {windows=windows};}
  if(action=="nvinfo")return NvI2c.Info();
  if(action=="displaydevices"){var list=new List<object>();for(uint a=0;a<32;a++){var adapter=new DisplayDevice();adapter.size=Marshal.SizeOf(adapter);if(!EnumDisplayDevices(null,a,ref adapter,0))break;for(uint b=0;b<32;b++){var child=new DisplayDevice();child.size=Marshal.SizeOf(child);if(!EnumDisplayDevices(adapter.name,b,ref child,1))break;list.Add(new {adapter=adapter.name,adapterDescription=adapter.description,name=child.name,description=child.description,id=child.id,flags=child.flags});}}return list;}
  var t=TargetAt(c);
  if(action=="hdr")return WindowsHdr.Run(t.device,c.ContainsKey("value")?Num(c,"value",0):(int?)null);
  if(action=="capabilities"){uint length;if(t.handle==IntPtr.Zero||!GetCapabilitiesStringLength(t.handle,out length)||length==0||length>65536)return NvI2c.Capabilities(t.device);var s=new StringBuilder((int)length);bool ok=CapabilitiesRequestAndCapabilitiesReply(t.handle,s,length);return ok?(object)new {code=0,text=s.ToString()}:NvI2c.Capabilities(t.device);}
  if(action=="modes"){var list=new List<string>();for(int i=0;i<8192;i++){var m=new DevMode();m.size=(ushort)Marshal.SizeOf(m);if(!EnumDisplaySettingsEx(t.device,i,ref m,0))break;if(m.bits>=24&&!list.Contains(ModeName(m)))list.Add(ModeName(m));}var current=Mode(t.device,-1);return new {current=ModeName(current),orientation=current.orientation*90,modes=list};}
  if(action=="mode"||action=="orientation"){
   DevMode current=Mode(t.device,-1),selected=current;bool found=action=="orientation";
   if(action=="mode"){string next=Str(c,"value","");for(int i=0;i<8192;i++){try{var m=Mode(t.device,i);if(ModeName(m)==next&&m.bits>=24){selected=m;found=true;break;}}catch{break;}}if(!found)throw new Exception("Mode not advertised by Windows");selected.x=current.x;selected.y=current.y;selected.orientation=current.orientation;selected.fields=0x20|0x80|0x40000|0x80000|0x100000|0x400000;}
   else{int angle=Num(c,"value",-1);if(angle<0||angle>270||angle%90!=0)throw new Exception("Invalid orientation");uint n=(uint)(angle/90);if((current.orientation%2)!=(n%2)){selected.width=current.height;selected.height=current.width;}selected.orientation=n;selected.fields=0x80|0x80000|0x100000;}
   int test=ChangeDisplaySettingsEx(t.device,ref selected,IntPtr.Zero,2,IntPtr.Zero);if(test!=0)throw new Exception("Windows rejected display mode test: "+test);int result=ChangeDisplaySettingsEx(t.device,ref selected,IntPtr.Zero,0,IntPtr.Zero);if(result!=0)throw new Exception("Display change failed: "+result);return new {code=0,current=ModeName(Mode(t.device,-1))};
  }
  if(action=="arrange"){string[] handles=Str(c,"handles","").Split(',');string layout=Str(c,"layout","halves");int cols=layout=="thirds"?3:2,rows=layout=="grid"?2:1;int capacity=cols*rows;for(int i=0;i<Math.Min(handles.Length,capacity);i++){long n;if(!long.TryParse(handles[i],out n))throw new Exception("Invalid window");var w=new IntPtr(n);if(!IsWindowVisible(w))continue;int x=t.work.left+(t.work.right-t.work.left)*(i%cols)/cols,y=t.work.top+(t.work.bottom-t.work.top)*(i/cols)/rows,width=(t.work.right-t.work.left)/cols,height=(t.work.bottom-t.work.top)/rows;ShowWindow(w,9);if(!SetWindowPos(w,IntPtr.Zero,x,y,width,height,0x0014))throw new Exception("Window could not be moved");}return new {code=0};}
  int code=Num(c,"code",-1),value=Num(c,"value",0);if(code<0||code>255||value<0||value>65535)throw new Exception("Invalid VCP parameters");
  bool extended=c.ContainsKey("extended")&&Convert.ToBoolean(c["extended"]);
  if(action=="rawget")return NvI2c.Read(t.device,new byte[]{1,(byte)Num(c,"pre",248),(byte)Num(c,"command",225),(byte)code},true);
  if(action!="get"&&action!="set")throw new Exception("Unknown action");
  if(extended){byte pre=(byte)Num(c,"pre",248),command=(byte)Num(c,"command",225);if(action=="get")return NvI2c.Read(t.device,new byte[]{1,pre,command,(byte)code},false);return NvI2c.Write(t.device,new byte[]{3,pre,command,(byte)code,(byte)(value>>8),(byte)value});}
  if(t.handle==IntPtr.Zero){if(action=="get")return NvI2c.Read(t.device,new byte[]{1,(byte)code},false);return NvI2c.Write(t.device,new byte[]{3,(byte)code,(byte)(value>>8),(byte)value});}
  if(action=="set"){bool ok=SetVCPFeature(t.handle,(byte)code,(uint)value);return ok?(object)new {code=0,Value=value,MaxValue=0,backend="windows-ddcci"}:NvI2c.Write(t.device,new byte[]{3,(byte)code,(byte)(value>>8),(byte)value});}
  uint type,read,max;bool readOk=GetVCPFeatureAndVCPFeatureReply(t.handle,(byte)code,out type,out read,out max);return readOk?(object)new {code=0,Value=read,MaxValue=max,backend="windows-ddcci"}:NvI2c.Read(t.device,new byte[]{1,(byte)code},false);
 }
 // The application has no console, so the pipes are read and written directly as UTF-8.
 public static void Main(){try{Serve(Run);}finally{foreach(var t in targets)if(t.handle!=IntPtr.Zero)DestroyPhysicalMonitor(t.handle);}}
 public static void Serve(Func<Dictionary<string,object>,object> run){
  var utf8=new UTF8Encoding(false);
  using(var input=new System.IO.StreamReader(Console.OpenStandardInput(),utf8))
  using(var output=new System.IO.StreamWriter(Console.OpenStandardOutput(),utf8){AutoFlush=true,NewLine="\n"}){
   output.WriteLine("{\"ready\":true,\"backend\":\"windows-native\"}");string line;
   while((line=input.ReadLine())!=null){object id=null;try{var c=json.Deserialize<Dictionary<string,object>>(line);id=c["id"];output.WriteLine(json.Serialize(new {id=id,result=run(c)}));}catch(Exception e){output.WriteLine(json.Serialize(new {id=id,error=e.Message}));}}
  }
 }
}

public static class NvI2c {
 [StructLayout(LayoutKind.Sequential)]struct I2cInfo {public uint version,mask;public byte ddc,address;public IntPtr reg;public uint regSize;public IntPtr data;public uint size,speed,speedKhz;public byte port;public uint portSet;}
 [DllImport("nvapi64.dll",EntryPoint="nvapi_QueryInterface",CallingConvention=CallingConvention.Cdecl)]static extern IntPtr Query(uint id);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int Initialize();
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int EnumDisplay(uint index,out IntPtr display);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Ansi)]delegate int DisplayName(IntPtr display,StringBuilder name);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int GpusFromDisplay(IntPtr display,[Out]IntPtr[] gpus,out uint count);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int OutputId(IntPtr display,out uint mask);
 [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int Transfer(IntPtr gpu,ref I2cInfo info);
 static bool initialized;static string error;static Transfer read,write;
 class Route {public string name;public IntPtr gpu;public uint mask;}
 static List<Route> routes=new List<Route>();
 public static void ResetRoutes(){initialized=false;error=null;routes.Clear();}
 static T Function<T>(uint id)where T:class{var p=Query(id);if(p==IntPtr.Zero)throw new Exception("NVAPI interface unavailable: "+id.ToString("X"));return Marshal.GetDelegateForFunctionPointer(p,typeof(T))as T;}
 static void Init(){if(initialized)return;initialized=true;try{int s=Function<Initialize>(0x0150e828)();if(s!=0)throw new Exception("NVAPI initialization: "+s);read=Function<Transfer>(0x2fde12c5);write=Function<Transfer>(0xe812eb07);var enumerate=Function<EnumDisplay>(0x9ABDD40D);var name=Function<DisplayName>(0x22a78b05);var gpus=Function<GpusFromDisplay>(0x34ef9506);var output=Function<OutputId>(0xd995937e);for(uint i=0;i<64;i++){IntPtr display;if(enumerate(i,out display)!=0)break;var text=new StringBuilder(64);var gpu=new IntPtr[64];uint count,mask;if(name(display,text)==0&&gpus(display,gpu,out count)==0&&count>0&&output(display,out mask)==0)routes.Add(new Route(){name=text.ToString(),gpu=gpu[0],mask=mask});}}catch(Exception e){error=e.Message;}}
 public static object Info(){Init();return new {available=error==null,error=error,structSize=Marshal.SizeOf(typeof(I2cInfo)),routes=routes.Select(r=>new {device=r.name,mask=r.mask}).ToArray()};}
 static Route Find(string device){Init();if(error!=null)throw new Exception(error);var route=routes.Find(r=>String.Equals(r.name,device,StringComparison.OrdinalIgnoreCase));if(route==null)throw new Exception("NVAPI has no I2C route for this display");return route;}
 static int TransferBytes(Route route,byte[] bytes,bool receive,byte address=0x6e,byte[] register=null){IntPtr buffer=Marshal.AllocHGlobal(bytes.Length),reg=IntPtr.Zero;try{Marshal.Copy(bytes,0,buffer,bytes.Length);var info=new I2cInfo();info.version=(uint)Marshal.SizeOf(info)|(3u<<16);info.mask=route.mask;info.ddc=1;info.address=address;info.data=buffer;info.size=(uint)bytes.Length;info.speed=0xffff;info.speedKhz=0;if(register!=null){reg=Marshal.AllocHGlobal(register.Length);Marshal.Copy(register,0,reg,register.Length);info.reg=reg;info.regSize=(uint)register.Length;}int result=(receive?read:write)(route.gpu,ref info);Marshal.Copy(buffer,bytes,0,bytes.Length);return result;}finally{Marshal.FreeHGlobal(buffer);if(reg!=IntPtr.Zero)Marshal.FreeHGlobal(reg);}}
 public static byte[] Packet(byte[] payload){var bytes=new byte[payload.Length+3];bytes[0]=0x51;bytes[1]=(byte)(0x80|payload.Length);Array.Copy(payload,0,bytes,2,payload.Length);byte checksum=0x6e;for(int i=0;i<bytes.Length-1;i++)checksum^=bytes[i];bytes[bytes.Length-1]=checksum;return bytes;}
 public static object Write(string device,byte[] payload){var route=Find(device);int result=TransferBytes(route,Packet(payload),false);return new {code=result,backend="nvapi-i2c"};}
 public static object Capabilities(string device){var route=Find(device);var text=new StringBuilder();for(int offset=0;offset<65500;){var request=Packet(new byte[]{0xf3,(byte)(offset>>8),(byte)offset});int s=TransferBytes(route,request,false);if(s!=0)return new {code=s,text=text.ToString()};Thread.Sleep(80);var reply=new byte[64];s=TransferBytes(route,reply,true);if(s!=0)return new {code=s,text=text.ToString()};int length=(reply[1]&0x7f)+3;if(reply[0]!=0x6e||length<6||length>64||reply[2]!=0xe3||((reply[3]<<8)|reply[4])!=offset)return new {code=-10003,text=text.ToString()};byte checksum=0x50;for(int i=0;i<length;i++)checksum^=reply[i];if(checksum!=0)return new {code=-10002,text=text.ToString()};int count=length-6;if(count==0)break;for(int i=0;i<count;i++){if(reply[5+i]==0)return new {code=0,text=text.ToString()};text.Append((char)reply[5+i]);}offset+=count;}return new {code=0,text=text.ToString()};}
 public static object Read(string device,byte[] payload,bool raw){var route=Find(device);int result=TransferBytes(route,Packet(payload),false);if(result!=0)return new {code=result,Value=(object)null,MaxValue=0,backend="nvapi-i2c"};Thread.Sleep(80);var reply=new byte[16];int status=TransferBytes(route,reply,true);if(raw)return new {code=status,request=Packet(payload),reply=reply,mask=route.mask,backend="nvapi-i2c"};
  if(status!=0)return new {code=status,Value=(object)null,MaxValue=0,backend="nvapi-i2c"};
  return Decode(payload,reply);
 }
 public static object Decode(byte[] payload,byte[] reply){
  if(reply.Length<11||(payload.Length!=2&&payload.Length!=4))return new {code=-10001,Value=(object)null,MaxValue=0,backend="nvapi-i2c"};
  int length=(reply[1]&0x7f)+3;bool supportWord=payload.Length==4&&payload[1]==248&&payload[2]==225&&payload[3]==0&&reply[5]==17;if(reply[0]!=0x6e||length!=11||length>reply.Length||reply[2]!=2||reply[3]!=0||reply[4]!=payload[1]||(payload.Length==4&&reply[5]!=payload[3]&&!supportWord))return new {code=-10001,Value=(object)null,MaxValue=0,backend="nvapi-i2c"};byte checksum=0x50;for(int i=0;i<length;i++)checksum^=reply[i];if(checksum!=0)return new {code=-10002,Value=(object)null,MaxValue=0,backend="nvapi-i2c"};
  int max=(reply[length-5]<<8)|reply[length-4],value=(reply[length-3]<<8)|reply[length-2];return new {code=0,Value=(object)value,MaxValue=max,backend="nvapi-i2c"};
 }
}
