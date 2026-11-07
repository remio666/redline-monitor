using System;
using System.Runtime.InteropServices;
using System.Threading;

// CCD structures are fixed-size ABI buffers; no vendor display service is used.
public static class WindowsHdr {
 [DllImport("user32.dll")]static extern int GetDisplayConfigBufferSizes(uint flags,out uint paths,out uint modes);
 [DllImport("user32.dll")]static extern int QueryDisplayConfig(uint flags,ref uint paths,IntPtr pathArray,ref uint modes,IntPtr modeArray,IntPtr topology);
 [DllImport("user32.dll")]static extern int DisplayConfigGetDeviceInfo(IntPtr request);
 [DllImport("user32.dll")]static extern int DisplayConfigSetDeviceInfo(IntPtr request);
 static IntPtr Buffer(int size,int type,long adapter,int id){var p=Marshal.AllocHGlobal(size);Marshal.Copy(new byte[size],0,p,size);Marshal.WriteInt32(p,0,type);Marshal.WriteInt32(p,4,size);Marshal.WriteInt64(p,8,adapter);Marshal.WriteInt32(p,16,id);return p;}
 public static object Run(string device,int? enabled){
  for(int attempt=0;attempt<3;attempt++){
   uint paths,modes;int status=GetDisplayConfigBufferSizes(2,out paths,out modes);if(status!=0)throw new Exception("Display config unavailable: "+status);
   if(paths>128||modes>1024)throw new Exception("Display config exceeds bounds");
   IntPtr path=Marshal.AllocHGlobal((int)Math.Max(paths,1)*72),mode=Marshal.AllocHGlobal((int)Math.Max(modes,1)*64);
   try{
    status=QueryDisplayConfig(2,ref paths,path,ref modes,mode,IntPtr.Zero);if(status==122)continue;if(status!=0)throw new Exception("Display config query failed: "+status);
    for(int i=0;i<paths;i++){
     var p=IntPtr.Add(path,i*72);long sourceAdapter=Marshal.ReadInt64(p);int sourceId=Marshal.ReadInt32(p,8);
     IntPtr source=Buffer(84,1,sourceAdapter,sourceId);string name;try{if(DisplayConfigGetDeviceInfo(source)!=0)continue;name=Marshal.PtrToStringUni(IntPtr.Add(source,20));}finally{Marshal.FreeHGlobal(source);}
     if(!String.Equals(name,device,StringComparison.OrdinalIgnoreCase))continue;
     long adapter=Marshal.ReadInt64(p,20);int id=Marshal.ReadInt32(p,28);
     IntPtr query=Buffer(36,15,adapter,id);try{
      status=DisplayConfigGetDeviceInfo(query);bool modern=status==0;
      if(!modern){Marshal.WriteInt32(query,0,9);Marshal.WriteInt32(query,4,32);status=DisplayConfigGetDeviceInfo(query);}
      if(status!=0)throw new Exception("HDR state unavailable: "+status);
      int bits=Marshal.ReadInt32(query,20),supportedMask=modern?16:1,enabledMask=modern?32:2;
      bool supported=(bits&supportedMask)!=0&&(bits&8)==0;
      if(enabled.HasValue){
       if(enabled!=0&&enabled!=1)throw new Exception("Invalid HDR state");
       if(!supported)throw new Exception("HDR is not supported on this output");
       IntPtr set=Buffer(24,modern?16:10,adapter,id);
       try{Marshal.WriteInt32(set,20,enabled.Value);status=DisplayConfigSetDeviceInfo(set);if(status!=0)throw new Exception("Windows rejected HDR change: "+status);}finally{Marshal.FreeHGlobal(set);}
       bool match=false;
       for(int poll=0;poll<20;poll++){Thread.Sleep(150);status=DisplayConfigGetDeviceInfo(query);if(status!=0)continue;bits=Marshal.ReadInt32(query,20);if(((bits&enabledMask)!=0)==(enabled==1)){match=true;break;}}
       if(!match)throw new Exception("HDR readback mismatch");
      }
      return new {Supported=supported,Enabled=(bits&enabledMask)!=0,Active=modern?Marshal.ReadInt32(query,32)==2:(bits&2)!=0,WideColorEnabled=modern?(bits&128)!=0:false,BitsPerColorChannel=Marshal.ReadInt32(query,28),api=modern?"HDR state (15/16)":"Advanced color (9/10)",backend="windows-ccd"};
     }finally{Marshal.FreeHGlobal(query);}
    }
    throw new Exception("No active display path matches this monitor");
   }finally{Marshal.FreeHGlobal(path);Marshal.FreeHGlobal(mode);}
  }
  throw new Exception("Display topology changed; refresh and try again");
 }
}
