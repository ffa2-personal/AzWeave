# TEMPORARY diagnostics: prints which programs Windows Restart Manager says use
# the installed .exe files, whenever the answer changes. It only asks.
param([string]$App,[int]$Seconds=90,[string]$Log='')
$code=@'
using System; using System.Runtime.InteropServices; using System.Collections.Generic;
public static class Rm {
  [StructLayout(LayoutKind.Sequential)] public struct RM_UNIQUE_PROCESS { public int dwProcessId; public System.Runtime.InteropServices.ComTypes.FILETIME ProcessStartTime; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct RM_PROCESS_INFO {
    public RM_UNIQUE_PROCESS Process;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=256)] public string strAppName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst=64)] public string strServiceShortName;
    public int ApplicationType; public uint AppStatus; public uint TSSessionId;
    [MarshalAs(UnmanagedType.Bool)] public bool bRestartable; }
  [DllImport("rstrtmgr.dll", CharSet=CharSet.Unicode)] static extern int RmStartSession(out uint h, int flags, System.Text.StringBuilder key);
  [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint h);
  [DllImport("rstrtmgr.dll", CharSet=CharSet.Unicode)] static extern int RmRegisterResources(uint h, uint nFiles, string[] files, uint nApps, IntPtr apps, uint nServices, string[] services);
  [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint h, out uint needed, ref uint n, [In,Out] RM_PROCESS_INFO[] apps, ref uint reasons);
  public static string Users(string[] files){
    uint h; var key=new System.Text.StringBuilder(64);
    int r=RmStartSession(out h,0,key); if(r!=0) return "RmStartSession "+r;
    try{
      r=RmRegisterResources(h,(uint)files.Length,files,0,IntPtr.Zero,0,null); if(r!=0) return "RmRegisterResources "+r;
      uint needed=0,n=0,reasons=0;
      r=RmGetList(h,out needed,ref n,null,ref reasons);
      if(r==0) return "";
      if(r!=234) return "RmGetList "+r;
      var apps=new RM_PROCESS_INFO[needed]; n=needed;
      r=RmGetList(h,out needed,ref n,apps,ref reasons); if(r!=0) return "RmGetList "+r;
      var parts=new List<string>();
      for(int i=0;i<n;i++) parts.Add("pid "+apps[i].Process.dwProcessId+" '"+apps[i].strAppName+"' type "+apps[i].ApplicationType+(apps[i].strServiceShortName!=""?" service "+apps[i].strServiceShortName:"")+" status "+apps[i].AppStatus);
      return string.Join("; ",parts)+" (reboot reasons "+reasons+")";
    } finally { RmEndSession(h); }
  }
}
'@
Add-Type -TypeDefinition $code
$last=$null
$read=0
$end=(Get-Date).AddSeconds($Seconds)
$stamp={ (Get-Date).ToUniversalTime().ToString('HH:mm:ss.fff') }
$files=@(Get-ChildItem -LiteralPath $App -Recurse -File -ErrorAction SilentlyContinue | Where-Object {$_.Extension -in '.exe','.dll','.chm'} | ForEach-Object FullName)
"[$(& $stamp)] RM watch started for: $($files -join ', ')"
while((Get-Date) -lt $end){
  $now=if($files.Count){[Rm]::Users($files)}else{'no files'}
  if($now -ne $last){
    "[$(& $stamp)] RM ($($files.Count) files): $(if($now){$now}else{'nobody'})"
    foreach($m in [regex]::Matches($now,'pid (\d+)')){
      $p=Get-CimInstance Win32_Process -Filter "ProcessId=$($m.Groups[1].Value)" -ErrorAction SilentlyContinue
      if($p){"    $($p.ProcessId) parent $($p.ParentProcessId) $($p.ExecutablePath) :: $($p.CommandLine)"}
    }
    $last=$now
  }
  # The setup program's own log, as it is written.
  if($Log -and (Test-Path -LiteralPath $Log)){
    try{
      $stream=[System.IO.File]::Open($Log,'Open','Read','ReadWrite,Delete')
      try{
        $null=$stream.Seek($read,'Begin')
        $reader=New-Object System.IO.StreamReader($stream)
        $text=$reader.ReadToEnd()
        $read=$stream.Length
      }finally{$stream.Dispose()}
      foreach($line in $text -split "`r?`n"){
        if($line -match 'RestartManager|Shutting down|application|Deleting file|Deleting directory: .*\\app\\(src|bin)$|Exception|failed|denied|in use'){"[$(& $stamp)] setup: $line"}
      }
    }catch{"[$(& $stamp)] setup log: $($_.Exception.Message)"}
  }
  Start-Sleep -Milliseconds 30
}
"[$(& $stamp)] RM watch ended"
