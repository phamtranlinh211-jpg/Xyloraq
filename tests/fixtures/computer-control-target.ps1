param(
    [Parameter(Mandatory = $true)][string]$ReadyPath,
    [Parameter(Mandatory = $true)][string]$OutputPath,
    [Parameter(Mandatory = $true)][string]$FocusSignalPath
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class XyloraqE2EFocus {
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool ShowWindow(IntPtr window, int command);
}
"@

$form = New-Object System.Windows.Forms.Form
$form.Text = "Xyloraq E2E Computer Target"
$form.StartPosition = "Manual"
$form.Location = New-Object System.Drawing.Point(160, 140)
$form.Size = New-Object System.Drawing.Size(720, 260)
$form.TopMost = $false
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false

$box = New-Object System.Windows.Forms.TextBox
$box.Multiline = $true
$box.AcceptsReturn = $true
$box.Dock = "Fill"
$box.Font = New-Object System.Drawing.Font("Consolas", 12)
$box.Text = "XYLORAQ_PRIVATE_INPUT_SHOULD_REDACT"
$box.SelectionStart = $box.Text.Length
$box.Add_TextChanged({
    [System.IO.File]::WriteAllText($OutputPath, $box.Text)
})
[System.IO.File]::WriteAllText($OutputPath, $box.Text)
$form.Controls.Add($box)

$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 100
$timer.Add_Tick({
    if ([System.IO.File]::Exists($FocusSignalPath)) {
        [System.IO.File]::Delete($FocusSignalPath)
        Start-Sleep -Milliseconds 700
        [void][XyloraqE2EFocus]::ShowWindow($form.Handle, 5)
        [void][XyloraqE2EFocus]::SetForegroundWindow($form.Handle)
        [void]$form.Activate()
        [void]$box.Focus()
        $box.SelectionStart = $box.Text.Length
    }
})
$form.Add_Shown({
    [void]$box.Focus()
    [System.IO.File]::WriteAllText($ReadyPath, "ready")
    $timer.Start()
})
$form.Add_FormClosed({ $timer.Stop() })
[void]$form.ShowDialog()
