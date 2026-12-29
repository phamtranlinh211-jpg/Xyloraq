param(
    [Parameter(Mandatory = $true)][string]$DialogTitle,
    [Parameter(Mandatory = $true)][string]$FilePath
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class XyloraqFileDialogNative {
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr FindWindow(string className, string windowName);
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetForegroundWindow(IntPtr window);
}
"@

$deadline = (Get-Date).AddSeconds(20)
$dialog = [IntPtr]::Zero
while ((Get-Date) -lt $deadline) {
    $dialog = [XyloraqFileDialogNative]::FindWindow("#32770", $DialogTitle)
    if ($dialog -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 100
}
if ($dialog -eq [IntPtr]::Zero) {
    throw "Could not find the expected native file dialog: $DialogTitle"
}
if (-not [XyloraqFileDialogNative]::SetForegroundWindow($dialog)) {
    throw "Could not activate the expected native file dialog: $DialogTitle"
}

Start-Sleep -Milliseconds 250
[System.Windows.Forms.SendKeys]::SendWait("%n")
Start-Sleep -Milliseconds 100
[System.Windows.Forms.SendKeys]::SendWait("^a")
[System.Windows.Forms.SendKeys]::SendWait($FilePath)
[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
Start-Sleep -Milliseconds 400
