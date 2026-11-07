$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /platform:x64 /target:exe /r:System.Web.Extensions.dll ("/out:"+(Join-Path $root 'src/native/DirectMonitorBridge.exe')) (Join-Path $root 'src/native/DirectMonitorBridge.cs') (Join-Path $root 'src/native/WindowsHdr.cs')
if($LASTEXITCODE -ne 0){throw 'Direct monitor bridge build failed'}
