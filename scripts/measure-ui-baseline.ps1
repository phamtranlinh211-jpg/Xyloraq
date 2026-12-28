[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string]$ExecutablePath,

    [int]$ProcessId = 0,

    [switch]$Launch,

    [ValidateRange(10, 600)]
    [int]$SampleSeconds = 30,

    [ValidateRange(1, 10)]
    [int]$SampleIntervalSeconds = 1,

    [string]$OutputDirectory = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) {
    throw "This baseline collector must run on Windows."
}
if ($Launch -and $ProcessId -ne 0) {
    throw "Use either -Launch or -ProcessId, not both."
}

$executable = (Resolve-Path -LiteralPath $ExecutablePath -ErrorAction Stop).Path
$appName = [System.IO.Path]::GetFileNameWithoutExtension($executable)

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $runStamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $OutputDirectory = Join-Path $env:LOCALAPPDATA "Xyloraq\P0-Baseline\$runStamp"
}
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$OutputDirectory = (Resolve-Path -LiteralPath $OutputDirectory).Path
$sessionJsonPath = Join-Path $OutputDirectory "session.json"
$samplesCsvPath = Join-Path $OutputDirectory "performance-samples.csv"

if (-not ("Xyloraq.Baseline.NativeMethods" -as [type])) {
    $nativeCode = @"
using System;
using System.Runtime.InteropServices;

namespace Xyloraq.Baseline
{
    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    public static class NativeMethods
    {
        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint GetDpiForWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO info);
    }
}
"@
    Add-Type -TypeDefinition $nativeCode -Language CSharp -ErrorAction Stop
}
Add-Type -AssemblyName System.Drawing -ErrorAction Stop

if ($Launch) {
    $existing = @(Get-Process -Name $appName -ErrorAction SilentlyContinue)
    if ($existing.Count -gt 0) {
        throw "Xyloraq is already running. Close it before using -Launch, or attach with -ProcessId."
    }

    $launchWatch = [System.Diagnostics.Stopwatch]::StartNew()
    $appProcess = Start-Process -FilePath $executable -PassThru
    $windowDeadline = [DateTime]::UtcNow.AddSeconds(90)
    $windowHandle = [IntPtr]::Zero

    while ([DateTime]::UtcNow -lt $windowDeadline) {
        try {
            $appProcess.Refresh()
            $windowHandle = $appProcess.MainWindowHandle
        }
        catch {
            $windowHandle = [IntPtr]::Zero
        }
        if ($windowHandle -ne [IntPtr]::Zero) { break }
        Start-Sleep -Milliseconds 250
    }

    if ($windowHandle -eq [IntPtr]::Zero) {
        throw "Xyloraq did not expose a main window within 90 seconds."
    }

    Write-Host "Main window detected. Wait until the first screen is actually usable."
    [void](Read-Host "Return to this console and press Enter when Xyloraq is ready")
    $launchWatch.Stop()
    $launchToReadyMs = [Math]::Round($launchWatch.Elapsed.TotalMilliseconds, 1)
}
else {
    if ($ProcessId -gt 0) {
        $appProcess = Get-Process -Id $ProcessId -ErrorAction Stop
    }
    else {
        $matchingProcesses = @(Get-Process -Name $appName -ErrorAction SilentlyContinue)
        if ($matchingProcesses.Count -eq 0) {
            throw "Xyloraq is not running. Start it first, or pass -Launch with its executable path."
        }
        if ($matchingProcesses.Count -gt 1) {
            throw "More than one Xyloraq process exists. Pass the main application PID with -ProcessId."
        }
        $appProcess = $matchingProcesses[0]
    }

    $appProcess.Refresh()
    $windowHandle = $appProcess.MainWindowHandle
    if ($windowHandle -eq [IntPtr]::Zero) {
        throw "The selected process has no main window. Verify that ProcessId belongs to the visible Xyloraq app."
    }
    $launchToReadyMs = $null
}

$appProcess.Refresh()
$windowHandle = $appProcess.MainWindowHandle
if ($windowHandle -eq [IntPtr]::Zero) {
    throw "Xyloraq's main window is no longer available."
}

try {
    $appVersion = (Get-Item -LiteralPath $executable).VersionInfo.ProductVersion
}
catch {
    $appVersion = $null
}
try {
    $signatureStatus = (Get-AuthenticodeSignature -LiteralPath $executable).Status.ToString()
}
catch {
    $signatureStatus = "Unavailable"
}
try {
    $osInfo = Get-CimInstance -ClassName Win32_OperatingSystem -ErrorAction Stop
    $osCaption = $osInfo.Caption
    $osVersion = $osInfo.Version
    $osBuild = $osInfo.BuildNumber
}
catch {
    $osCaption = [Environment]::OSVersion.VersionString
    $osVersion = $null
    $osBuild = $null
}
try {
    $computerInfo = Get-CimInstance -ClassName Win32_ComputerSystem -ErrorAction Stop
    $processorInfo = @(Get-CimInstance -ClassName Win32_Processor -ErrorAction Stop)
    $cpuNames = @($processorInfo | ForEach-Object { $_.Name } | Sort-Object -Unique)
    $physicalCoreCount = ($processorInfo | Measure-Object -Property NumberOfCores -Sum).Sum
    $logicalProcessorCount = ($processorInfo | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum
    if ($null -eq $logicalProcessorCount -or [int]$logicalProcessorCount -lt 1) {
        $logicalProcessorCount = [Environment]::ProcessorCount
    }
    $installedMemoryBytes = [double]$computerInfo.TotalPhysicalMemory
    $manufacturer = $computerInfo.Manufacturer
    $model = $computerInfo.Model
}
catch {
    $cpuNames = @()
    $physicalCoreCount = $null
    $logicalProcessorCount = [Environment]::ProcessorCount
    $installedMemoryBytes = $null
    $manufacturer = $null
    $model = $null
}

$captures = [System.Collections.Generic.List[object]]::new()
$logicalProcessorCount = [Math]::Max(1, [int]$logicalProcessorCount)
$sessionCreatedAt = [DateTime]::UtcNow.ToString("o")

function Get-DescendantProcessIds {
    param([Parameter(Mandatory = $true)][int]$RootProcessId)

    $allProcesses = @(Get-CimInstance -ClassName Win32_Process -Property ProcessId, ParentProcessId -ErrorAction Stop)
    $ids = [System.Collections.Generic.HashSet[int]]::new()
    [void]$ids.Add($RootProcessId)

    do {
        $added = 0
        foreach ($record in $allProcesses) {
            $childId = [int]$record.ProcessId
            $parentId = [int]$record.ParentProcessId
            if ($ids.Contains($parentId) -and -not ($ids.Contains($childId))) {
                [void]$ids.Add($childId)
                $added++
            }
        }
    } while ($added -gt 0)

    return @($ids | ForEach-Object { [int]$_ } | Sort-Object)
}

function Save-SessionIndex {
    $document = [ordered]@{
        schemaVersion = 1
        createdAtUtc = $sessionCreatedAt
        executablePath = $executable
        appVersion = $appVersion
        authenticodeStatus = $signatureStatus
        processId = $appProcess.Id
        launchToUserConfirmedReadyMs = $launchToReadyMs
        operatingSystem = [ordered]@{
            caption = $osCaption
            version = $osVersion
            build = $osBuild
        }
        hardware = [ordered]@{
            manufacturer = $manufacturer
            model = $model
            cpuNames = $cpuNames
            physicalCores = $physicalCoreCount
            logicalProcessors = $logicalProcessorCount
            installedMemoryMB = if ($null -ne $installedMemoryBytes) { [Math]::Round($installedMemoryBytes / 1MB, 0) } else { $null }
        }
        logicalProcessorCount = $logicalProcessorCount
        sampleSeconds = $SampleSeconds
        sampleIntervalSeconds = $SampleIntervalSeconds
        captures = @($captures.ToArray())
        privacy = "Screenshots and metrics are stored locally. This script does not upload them."
    }
    $document | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $sessionJsonPath -Encoding UTF8
}

Save-SessionIndex
Write-Host ""
Write-Host "Xyloraq P0 baseline collector"
Write-Host "Output: $OutputDirectory"
Write-Host "App PID: $($appProcess.Id) | Version: $appVersion | Signature: $signatureStatus"
Write-Host "Each capture takes a window screenshot and samples the app process tree for $SampleSeconds seconds."
Write-Host "Use a clean test workspace. Screenshots can contain personal content; files stay on this PC."
Write-Host "Before each capture, navigate to the target page and set the required window size/theme."
Write-Host ""

$captureNumber = 0
while ($true) {
    $label = Read-Host "Capture label (for example Chat-Light-1440x920; Q to finish)"
    if ($label -match "^(?i:q|quit|exit)$") { break }
    if ([string]::IsNullOrWhiteSpace($label)) { continue }

    $safeLabel = [Regex]::Replace($label.Trim(), "[^A-Za-z0-9_-]+", "-").Trim("-")
    if ([string]::IsNullOrWhiteSpace($safeLabel)) {
        Write-Warning "The label must contain at least one letter or number."
        continue
    }

    $appProcess.Refresh()
    $windowHandle = $appProcess.MainWindowHandle
    if ($windowHandle -eq [IntPtr]::Zero) {
        throw "Xyloraq's main window closed or became unavailable during capture."
    }
    [void][Xyloraq.Baseline.NativeMethods]::SetForegroundWindow($windowHandle)
    Start-Sleep -Milliseconds 500

    $rect = New-Object Xyloraq.Baseline.RECT
    if (-not [Xyloraq.Baseline.NativeMethods]::GetWindowRect($windowHandle, [ref]$rect)) {
        throw "Could not read the Xyloraq window bounds."
    }
    $windowWidth = $rect.Right - $rect.Left
    $windowHeight = $rect.Bottom - $rect.Top
    if ($windowWidth -lt 200 -or $windowHeight -lt 200) {
        throw "The Xyloraq window bounds are invalid or minimized."
    }

    try {
        $dpi = [Xyloraq.Baseline.NativeMethods]::GetDpiForWindow($windowHandle)
    }
    catch {
        $dpi = 96
    }
    if ($dpi -lt 72) { $dpi = 96 }
    $displayScalePercent = [Math]::Round(($dpi / 96.0) * 100, 1)

    $monitorBounds = $null
    $monitorHandle = [Xyloraq.Baseline.NativeMethods]::MonitorFromWindow($windowHandle, 2)
    if ($monitorHandle -ne [IntPtr]::Zero) {
        $monitorInfo = New-Object Xyloraq.Baseline.MONITORINFO
        $monitorInfo.cbSize = [System.Runtime.InteropServices.Marshal]::SizeOf($monitorInfo)
        if ([Xyloraq.Baseline.NativeMethods]::GetMonitorInfo($monitorHandle, [ref]$monitorInfo)) {
            $monitorBounds = [ordered]@{
                left = $monitorInfo.rcMonitor.Left
                top = $monitorInfo.rcMonitor.Top
                right = $monitorInfo.rcMonitor.Right
                bottom = $monitorInfo.rcMonitor.Bottom
                width = $monitorInfo.rcMonitor.Right - $monitorInfo.rcMonitor.Left
                height = $monitorInfo.rcMonitor.Bottom - $monitorInfo.rcMonitor.Top
                workAreaWidth = $monitorInfo.rcWork.Right - $monitorInfo.rcWork.Left
                workAreaHeight = $monitorInfo.rcWork.Bottom - $monitorInfo.rcWork.Top
            }
        }
    }

    $captureNumber++
    $captureStamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $screenshotName = "{0:D2}-{1}-{2}.png" -f $captureNumber, $safeLabel, $captureStamp
    $screenshotPath = Join-Path $OutputDirectory $screenshotName

    $bitmap = $null
    $graphics = $null
    try {
        $bitmap = [System.Drawing.Bitmap]::new($windowWidth, $windowHeight)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        $graphics.CopyFromScreen(
            $rect.Left,
            $rect.Top,
            0,
            0,
            $bitmap.Size,
            [System.Drawing.CopyPixelOperation]::SourceCopy
        )
        $bitmap.Save($screenshotPath, [System.Drawing.Imaging.ImageFormat]::Png)
    }
    finally {
        if ($null -ne $graphics) { $graphics.Dispose() }
        if ($null -ne $bitmap) { $bitmap.Dispose() }
    }

    Write-Host "Captured $screenshotName"
    Write-Host "Sampling process group for $SampleSeconds seconds. You can interact with Xyloraq during this period."

    $rows = [System.Collections.Generic.List[object]]::new()
    $previousCpu = @{}
    $previousSampleAt = $null
    $captureDeadline = [DateTime]::UtcNow.AddSeconds($SampleSeconds)

    while ([DateTime]::UtcNow -lt $captureDeadline) {
        $sampleWatch = [System.Diagnostics.Stopwatch]::StartNew()
        $sampleAt = [DateTime]::UtcNow
        $treeIds = @(Get-DescendantProcessIds -RootProcessId $appProcess.Id)
        $processes = @(Get-Process -Id $treeIds -ErrorAction SilentlyContinue)
        $workingSetBytes = [double]0
        $privateBytes = [double]0
        $cpuDeltaSeconds = [double]0

        foreach ($process in $processes) {
            $workingSetBytes += [double]$process.WorkingSet64
            $privateBytes += [double]$process.PrivateMemorySize64

            try { $processStartTicks = $process.StartTime.ToUniversalTime().Ticks }
            catch { $processStartTicks = 0 }

            $cpuKey = "{0}:{1}" -f $process.Id, $processStartTicks
            try { $cpuSeconds = [double]$process.CPU }
            catch { $cpuSeconds = [double]0 }

            if ($previousCpu.ContainsKey($cpuKey)) {
                $delta = $cpuSeconds - [double]$previousCpu[$cpuKey]
                if ($delta -gt 0) { $cpuDeltaSeconds += $delta }
            }
            $previousCpu[$cpuKey] = $cpuSeconds
        }

        $cpuPercentMachine = $null
        if ($null -ne $previousSampleAt) {
            $elapsedSeconds = [Math]::Max(0.001, ($sampleAt - $previousSampleAt).TotalSeconds)
            $cpuPercentMachine = ($cpuDeltaSeconds / $elapsedSeconds / $logicalProcessorCount) * 100
        }

        $rows.Add([pscustomobject]@{
            CaptureLabel = $safeLabel
            TimestampUtc = $sampleAt.ToString("o")
            ProcessCount = $processes.Count
            WorkingSetMB = [Math]::Round($workingSetBytes / 1MB, 2)
            PrivateMemoryMB = [Math]::Round($privateBytes / 1MB, 2)
            CpuPercentMachine = if ($null -eq $cpuPercentMachine) { $null } else { [Math]::Round($cpuPercentMachine, 2) }
            ProcessIds = (@($processes | ForEach-Object { $_.Id } | Sort-Object) -join ";")
            ProcessNames = (@($processes | ForEach-Object { $_.ProcessName } | Sort-Object -Unique) -join ";")
        })

        $previousSampleAt = $sampleAt
        $sampleWatch.Stop()
        $remainingMilliseconds = ($SampleIntervalSeconds * 1000) - $sampleWatch.ElapsedMilliseconds
        if ($remainingMilliseconds -gt 0) { Start-Sleep -Milliseconds $remainingMilliseconds }
    }

    if ($rows.Count -gt 0) {
        if (Test-Path -LiteralPath $samplesCsvPath) {
            $rows | Export-Csv -LiteralPath $samplesCsvPath -NoTypeInformation -Append -Encoding UTF8
        }
        else {
            $rows | Export-Csv -LiteralPath $samplesCsvPath -NoTypeInformation -Encoding UTF8
        }
    }

    $cpuValues = @($rows | Where-Object { $null -ne $_.CpuPercentMachine } | ForEach-Object { [double]$_.CpuPercentMachine })
    $workingSetValues = @($rows | ForEach-Object { [double]$_.WorkingSetMB })
    $privateValues = @($rows | ForEach-Object { [double]$_.PrivateMemoryMB })
    $processCountValues = @($rows | ForEach-Object { [int]$_.ProcessCount })
    $summary = [ordered]@{
        sampleCount = $rows.Count
        averageCpuPercentMachine = if ($cpuValues.Count) { [Math]::Round(($cpuValues | Measure-Object -Average).Average, 2) } else { $null }
        peakCpuPercentMachine = if ($cpuValues.Count) { [Math]::Round(($cpuValues | Measure-Object -Maximum).Maximum, 2) } else { $null }
        averageWorkingSetMB = if ($workingSetValues.Count) { [Math]::Round(($workingSetValues | Measure-Object -Average).Average, 2) } else { $null }
        peakWorkingSetMB = if ($workingSetValues.Count) { [Math]::Round(($workingSetValues | Measure-Object -Maximum).Maximum, 2) } else { $null }
        averagePrivateMemoryMB = if ($privateValues.Count) { [Math]::Round(($privateValues | Measure-Object -Average).Average, 2) } else { $null }
        peakPrivateMemoryMB = if ($privateValues.Count) { [Math]::Round(($privateValues | Measure-Object -Maximum).Maximum, 2) } else { $null }
        maxProcessCount = if ($processCountValues.Count) { ($processCountValues | Measure-Object -Maximum).Maximum } else { $null }
    }

    $captures.Add([pscustomobject]@{
        label = $safeLabel
        capturedAtUtc = [DateTime]::UtcNow.ToString("o")
        screenshot = $screenshotName
        window = [ordered]@{
            left = $rect.Left
            top = $rect.Top
            width = $windowWidth
            height = $windowHeight
        }
        windowDpi = [int]$dpi
        displayScalePercent = $displayScalePercent
        monitor = $monitorBounds
        performance = $summary
    })

    Save-SessionIndex
    Write-Host ("Finished {0}: avg CPU {1}% of machine, peak working set {2} MB, peak private memory {3} MB." -f $safeLabel, $summary.averageCpuPercentMachine, $summary.peakWorkingSetMB, $summary.peakPrivateMemoryMB)

    Write-Host "Sampling finished. Switch back to this PowerShell terminal for the next label."
    try { [Console]::Beep(880, 180) } catch { }
}

Save-SessionIndex
Write-Host ""
Write-Host "Baseline capture completed."
Write-Host "Screenshots: $OutputDirectory"
Write-Host "Metrics CSV: $samplesCsvPath"
Write-Host "Session summary: $sessionJsonPath"
Write-Host "No files were uploaded. Review screenshots before sharing them."
