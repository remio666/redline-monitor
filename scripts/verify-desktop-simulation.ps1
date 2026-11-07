$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$package = Get-Content -LiteralPath (Join-Path $taskRoot 'package.json') -Raw | ConvertFrom-Json
$artifact = Join-Path $taskRoot "dist/Redline-Monitor-$($package.version).exe"
if (-not (Test-Path -LiteralPath $artifact)) { throw 'Portable package missing' }
$env:REDLINE_NO_HARDWARE = '1'
$env:REDLINE_SIMULATION_DATA = Join-Path $taskRoot "output/packaged-simulation-v$($package.version)"
$fixtureData = Join-Path $env:REDLINE_SIMULATION_DATA 'data'
$null = New-Item -ItemType Directory -Path $fixtureData -Force
$fixtureSettings = Join-Path $fixtureData 'settings.json'
# This launch-only fixture must fully exit in finally when CloseMainWindow is used.
$fixtureConfig = if (Test-Path -LiteralPath $fixtureSettings) { Get-Content -LiteralPath $fixtureSettings -Raw | ConvertFrom-Json } else { [PSCustomObject]@{ profiles = @(); usage = @{} } }
if (-not $fixtureConfig.appSettings) { $fixtureConfig | Add-Member -NotePropertyName appSettings -NotePropertyValue ([PSCustomObject]@{}) -Force }
$fixtureConfig.appSettings | Add-Member -NotePropertyName closeToTray -NotePropertyValue $false -Force
[IO.File]::WriteAllText($fixtureSettings, ($fixtureConfig | ConvertTo-Json -Depth 50), [Text.UTF8Encoding]::new($false))
$beforeIds = @(Get-Process | Select-Object -ExpandProperty Id)
$launched = Start-Process -FilePath $artifact -ArgumentList '--simulate' -WindowStyle Hidden -PassThru
$mainId = $null
try {
    $result = $null
    for ($attempt = 0; $attempt -lt 50; $attempt++) {
        $newProcesses = @(Get-Process | Where-Object { $_.Id -notin $beforeIds -and $_.ProcessName -eq 'Redline Monitor' })
        if ($newProcesses.Count) {
            $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalAddress -eq '127.0.0.1' -and $_.OwningProcess -in $newProcesses.Id })
            foreach ($listener in $listeners) {
                try {
                    $candidate = Invoke-RestMethod -Uri "http://127.0.0.1:$($listener.LocalPort)/api/state" -TimeoutSec 2
                    if ($candidate.simulated -ne $true -or $candidate.backend.transport -ne 'simulated') { throw 'Packaged app is not simulated' }
                    $mainId = $listener.OwningProcess
                    if ($candidate.connected -and -not $candidate.busy) { $result = $candidate; break }
                } catch {
                    if ($_.Exception.Message -eq 'Packaged app is not simulated') { throw }
                }
            }
        }
        if ($result) { break }
        Start-Sleep -Milliseconds 300
    }
    if (-not $result) { throw 'Simulated desktop did not become ready' }
    $newNative = @(Get-Process -Name DirectMonitorBridge -ErrorAction SilentlyContinue | Where-Object { $_.Id -notin $beforeIds })
    if ($newNative.Count) { throw 'Native hardware bridge unexpectedly started' }
    $report = [ordered]@{
        date = (Get-Date).ToUniversalTime().ToString('o')
        version = $package.version
        artifact = (Split-Path -Leaf $artifact)
        launchArguments = @('--simulate')
        hardwareProhibited = $env:REDLINE_NO_HARDWARE -eq '1'
        simulated = $result.simulated
        transport = $result.backend.transport
        connected = $result.connected
        editableControls = @($result.controls | Where-Object editable).Count
        devices = @($result.devices).Count
        nativeProcessesStarted = $newNative.Count
        isolatedDataPath = $env:REDLINE_SIMULATION_DATA
        mainProcessId = $mainId
    }
    if ($report.devices -ne 2 -or $report.editableControls -lt 50) { throw 'Incomplete simulated desktop state' }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $taskRoot "research/desktop-simulation-v$($package.version).json") -Encoding utf8
    $report | ConvertTo-Json -Depth 6
} finally {
    if ($mainId) {
        $ownMain = Get-Process -Id $mainId -ErrorAction SilentlyContinue
        if ($ownMain) {
            $null = $ownMain.CloseMainWindow()
            try { $ownMain.WaitForExit(10000) | Out-Null } catch {}
        }
    }
}
