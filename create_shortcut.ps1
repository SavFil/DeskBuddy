$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [System.IO.Path]::Combine([System.Environment]::GetFolderPath('Desktop'), "Custom Sidebar.lnk")
$Shortcut = $WshShell.CreateShortcut($DesktopPath)

# Configure the shortcut to run PowerShell invisibly in the background
$Shortcut.TargetPath = "powershell.exe"
$Shortcut.Arguments = "-ExecutionPolicy Bypass -WindowStyle Hidden -STA -File `"$PSScriptRoot\launch.ps1`""
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.IconLocation = "shell32.dll,22" # Icon index 22 is an elegant star/shield or widget icon
$Shortcut.Description = "Launch Custom Desktop Sidebar"
$Shortcut.Save()

Write-Host "Desktop shortcut created successfully at: $DesktopPath"
