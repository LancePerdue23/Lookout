param([int]$ControllerId, [switch]$Announce)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$owner = Get-Process -Id $ControllerId
$address = 'http://127.0.0.1:50690'
$version = ''
try {
 $verFile = Join-Path $PSScriptRoot 'version.json'
 if (Test-Path -LiteralPath $verFile) {
  $v = (Get-Content -LiteralPath $verFile -Raw | ConvertFrom-Json).version
  if ($v) { $version = "v$v" }
 }
} catch {}
$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Text = if ($version) { "Lookout $version" } else { 'Lookout TV controller' }
$tray.Icon = New-Object System.Drawing.Icon((Join-Path $PSScriptRoot 'lookout.ico'), [Windows.Forms.SystemInformation]::SmallIconSize)
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$open = $menu.Items.Add('Open Lookout')
$open.Font = New-Object System.Drawing.Font($open.Font, [System.Drawing.FontStyle]::Bold)
$open.add_Click({ Start-Process $address })
$tray.add_DoubleClick({ Start-Process $address })
$tryItem = $menu.Items.Add('Try without pairing')
$tryItem.add_Click({ Start-Process "$address/try" })
$menu.Items.Add('-') | Out-Null
if ($version) {
 $verItem = $menu.Items.Add("Lookout $version")
 $verItem.Enabled = $false
}
$quit = $menu.Items.Add('Quit Lookout')
$quit.add_Click({
 try {
  if (!$owner.HasExited) {
   Invoke-RestMethod "$address/quit" -Method Post -ContentType 'application/json' -Headers @{Origin=$address} -Body '{}' -TimeoutSec 3 | Out-Null
  }
 } catch { $tray.ShowBalloonTip(3000,'Lookout','Controller busy. Try again shortly.',[Windows.Forms.ToolTipIcon]::Info) }
})
$tray.ContextMenuStrip = $menu
$tray.add_BalloonTipClicked({ Start-Process $address })
$notifiedVersion = ''
$ticks = 0
$watch = New-Object System.Windows.Forms.Timer
$watch.Interval = 1500
$watch.add_Tick({
 if ($owner.HasExited) { [Windows.Forms.Application]::ExitThread(); return }
 $script:ticks++
 if ($script:ticks -eq 8 -or ($script:ticks -gt 8 -and ($script:ticks % 1200) -eq 0)) {
  try {
   $st = Invoke-RestMethod "$address/state" -TimeoutSec 2
   if ($st.update -and $st.update.available -and $st.update.latest -and $st.update.latest -ne $script:notifiedVersion) {
    $script:notifiedVersion = [string]$st.update.latest
    $tray.ShowBalloonTip(6000, 'Lookout Update Available', "Lookout v$($script:notifiedVersion) is ready. Click here to update smoothly in place.", [Windows.Forms.ToolTipIcon]::Info)
   }
  } catch {}
 }
})
try {
 $tray.Visible = $true
 if ($Announce) { $tray.ShowBalloonTip(3000,'Lookout','Running here. Double-click the icon to open the dashboard.',[Windows.Forms.ToolTipIcon]::Info) }
 $watch.Start()
 [Windows.Forms.Application]::Run()
} finally {
 $watch.Dispose()
 $tray.Visible = $false
 $tray.Dispose()
 $menu.Dispose()
}
