# Run under pwsh on a Windows runner. Only this test's processes and files are touched.
param([Parameter(Mandatory)][string]$Archive)
$ErrorActionPreference = 'Stop'
$temp = [IO.Directory]::CreateTempSubdirectory('EscapeHunt-').FullName
$root = Join-Path $temp '联机 测试'
$saves = Join-Path $temp '游戏 存档'
$portFile = Join-Path $saves 'port.txt'

function Invoke-DeskApi([string]$Path, [string]$Token, [hashtable]$Data) {
    $request = @{ Uri = "$origin/api/$Path"; NoProxy = $true; TimeoutSec = 8; MaximumRedirection = 0 }
    if ($Token) { $request.Headers = @{ Authorization = "Bearer $Token" } }
    if ($null -ne $Data) {
        $request.Method = 'POST'
        $request.ContentType = 'application/json; charset=utf-8'
        $request.Body = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $Data -Compress))
    }
    Invoke-RestMethod @request
}

try {
    [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $Archive).Path, $root)
    $app = Join-Path $root '客厅主持台-Windows'
    $start = [Diagnostics.ProcessStartInfo]::new((Join-Path $app '客厅主持台.exe'))
    $start.UseShellExecute = $false
    $start.Environment['FLOOR_NO_OPEN'] = '1'
    $start.Environment['FLOOR_DATA_DIR'] = $saves
    foreach ($attempt in 1, 2) {
        $backend = $null
        $launcher = [Diagnostics.Process]::Start($start)
        try {
            # On restart port.txt already exists. Check the listener belongs to this launch.
            $timer = [Diagnostics.Stopwatch]::StartNew()
            while ($true) {
                if ($launcher.HasExited) { throw 'Windows launcher exited too early' }
                if ($timer.Elapsed.TotalSeconds -gt 40) { throw 'Windows launcher did not start its server' }
                Start-Sleep -Milliseconds 250
                if (!$backend) {
                    $filter = "ParentProcessId = $($launcher.Id) AND Name = 'node.exe'"
                    $child = Get-CimInstance Win32_Process -Filter $filter -OperationTimeoutSec 5
                    if (!$child -or $child.ExecutablePath -ne (Join-Path $app 'runtime\node.exe')) { continue }
                    $backend = Get-Process -Id $child.ProcessId
                    $null = $backend.Handle  # Retain the exact process even after it exits.
                }
                if (!(Test-Path -LiteralPath $portFile)) { continue }
                $port = [IO.File]::ReadAllText($portFile)
                if ($port -notin '8080', '8088', '5173') { continue }
                $filter = "OwningProcess = $($backend.Id) AND LocalPort = $port AND State = 2"
                if (Get-CimInstance MSFT_NetTCPConnection -Namespace 'root\StandardCimv2' -Filter $filter -OperationTimeoutSec 5) { break }
            }
            $origin = "http://127.0.0.1:$port"
            $config = Invoke-DeskApi 'config'
            if ($config.app -ne 'floor-desk' -or !$config.persistent) { throw 'Persistence unavailable' }
            if ($attempt -eq 1) {
                $firstOrigin = $origin
                $room = Invoke-DeskApi 'rooms' '' @{}
                $route = "rooms/$($room.code)"
                $player = Invoke-DeskApi "$route/join" '' @{ name = '星辰'; seat = 4 }
                $null = Invoke-DeskApi "$route/action" $player.token @{ type = 'save'; notes = '房间记录' }
            } else {
                $desk = Invoke-DeskApi $route $room.token
                $phone = Invoke-DeskApi $route $player.token
                if ($origin -ne $firstOrigin -or $desk.me -ne 'host' -or $desk.players[0].seat -ne 4 -or
                    $phone.private.notes -ne '房间记录' -or $desk.private) { throw 'Room recovery or isolation failed' }
            }
        } finally {
            # Abruptly close the GUI only. Its child's stdin should reach EOF and trigger a save.
            if (!$launcher.HasExited) { $launcher.Kill() }
            if (!$launcher.WaitForExit(5000)) { throw 'GUI failed to stop' }
            if ($backend -and !$backend.WaitForExit(10000)) {
                $backend.Kill()
                $null = $backend.WaitForExit(5000)
                throw 'Game server remained alive after losing the GUI'
            }
        }
    }
    Write-Host 'Windows launcher, room, join, private note and restart verified.'
} finally {
    Remove-Item -LiteralPath $temp -Recurse -Force
}
