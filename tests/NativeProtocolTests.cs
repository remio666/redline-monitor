using System;
using System.Web.Script.Serialization;
public static class NativeProtocolTests{
 public static void Main(){
  var json=new JavaScriptSerializer();
  byte[] support={110,136,2,0,248,17,255,255,221,63,191,0,0,0,0,0};
  byte[] low={110,136,2,0,248,85,0,1,0,1,25,0,0,0,0,0};
  byte[] damaged=(byte[])low.Clone();damaged[10]^=1;
  byte[] shortReply=(byte[])low.Clone();shortReply[1]=134;
  Console.WriteLine(json.Serialize(new {
   packet=NvI2c.Packet(new byte[]{3,248,225,85,0,0}),
   support=NvI2c.Decode(new byte[]{1,248,225,0},support),
   low=NvI2c.Decode(new byte[]{1,248,225,85},low),
   wrongOpcode=NvI2c.Decode(new byte[]{1,248,225,84},low),
   wrongSupport=NvI2c.Decode(new byte[]{1,226,160,0},support),
   damaged=NvI2c.Decode(new byte[]{1,248,225,85},damaged),
   shortReply=NvI2c.Decode(new byte[]{1,248,225,85},shortReply),
   truncated=NvI2c.Decode(new byte[]{1,248,225,85},new byte[5])
  }));
 }
}
