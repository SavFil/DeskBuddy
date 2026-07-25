$WshShell = New-Object -ComObject WScript.Shell
$DesktopPath = [System.IO.Path]::Combine([System.Environment]::GetFolderPath('Desktop'), "DeskBuddy.lnk")
$Shortcut = $WshShell.CreateShortcut($DesktopPath)

# Configure the shortcut to run portable DeskBuddy.exe
$Shortcut.TargetPath = "$PSScriptRoot\DeskBuddy.exe"
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.IconLocation = "shell32.dll,22" # Icon index 22 is an elegant widget star icon
$Shortcut.Description = "Launch DeskBuddy Portable App"
$Shortcut.Save()

Write-Host "Desktop shortcut created successfully at: $DesktopPath"
