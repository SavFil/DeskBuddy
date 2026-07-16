Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# 1. Compile Win32 Util Signatures (Version 4 for clean reload)
$signature = @"
[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);

[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
public static extern IntPtr FindWindowEx(IntPtr hwndParent, IntPtr hwndChildAfter, string lpszClass, string lpszWindow);

[DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
public static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder lpString, int nMaxCount);

[DllImport("user32.dll", SetLastError = true)]
public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

[DllImport("user32.dll", SetLastError = true)]
public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

[DllImport("user32.dll", SetLastError = true)]
public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

[DllImport("user32.dll")]
public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

[DllImport("user32.dll")]
public static extern bool SetForegroundWindow(IntPtr hWnd);

[DllImport("user32.dll")]
public static extern IntPtr GetForegroundWindow();

[DllImport("user32.dll")]
public static extern bool IsWindowVisible(IntPtr hWnd);

[DllImport("user32.dll", SetLastError = true)]
public static extern bool DestroyIcon(IntPtr hIcon);

[DllImport("user32.dll", SetLastError = true)]
public static extern bool PostMessage(IntPtr hWnd, uint Msg, int wParam, int lParam);

[DllImport("user32.dll", SetLastError = true)]
public static extern IntPtr SetParent(IntPtr hWndChild, IntPtr hWndNewParent);

[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)]
public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

[DllImport("user32.dll")]
[return: MarshalAs(UnmanagedType.Bool)]
public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

public static IntPtr GetWallpaperWorkerW() {
    IntPtr progman = FindWindow("Progman", null);
    IntPtr result = IntPtr.Zero;
    
    // Send 0x052C to Progman to spawn WorkerW
    SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, 0, 1000, out result);
    
    IntPtr workerw = IntPtr.Zero;
    EnumWindows(delegate(IntPtr hwnd, IntPtr lParam) {
        IntPtr shellDll = FindWindowEx(hwnd, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (shellDll != IntPtr.Zero) {
            // Find the next sibling of class WorkerW
            workerw = FindWindowEx(IntPtr.Zero, hwnd, "WorkerW", null);
        }
        return true;
    }, IntPtr.Zero);
    
    if (workerw == IntPtr.Zero) {
        workerw = FindWindow("WorkerW", null);
    }
    
    return workerw;
}

public static IntPtr FindDeskBuddyWindow() {
    // 1. Search top-level windows
    IntPtr hwnd = IntPtr.Zero;
    while (true) {
        hwnd = FindWindowEx(IntPtr.Zero, hwnd, null, null);
        if (hwnd == IntPtr.Zero) {
            break;
        }
        System.Text.StringBuilder sb = new System.Text.StringBuilder(256);
        int len = GetWindowText(hwnd, sb, sb.Capacity);
        if (len > 0) {
            string title = sb.ToString();
            if (title.Contains("DeskBuddy")) {
                return hwnd;
            }
        }
    }
    
    // 2. Search child windows of WorkerW (wallpaper mode)
    IntPtr workerw = GetWallpaperWorkerW();
    if (workerw != IntPtr.Zero) {
        hwnd = IntPtr.Zero;
        while (true) {
            hwnd = FindWindowEx(workerw, hwnd, null, null);
            if (hwnd == IntPtr.Zero) {
                break;
            }
            System.Text.StringBuilder sb = new System.Text.StringBuilder(256);
            int len = GetWindowText(hwnd, sb, sb.Capacity);
            if (len > 0) {
                string title = sb.ToString();
                if (title.Contains("DeskBuddy")) {
                    return hwnd;
                }
            }
        }
    }
    
    return IntPtr.Zero;
}

public static void SetWallpaperMode(IntPtr hwnd) {
    IntPtr workerw = GetWallpaperWorkerW();
    if (workerw != IntPtr.Zero) {
        SetParent(hwnd, workerw);
    }
    
    int style = GetWindowLong(hwnd, -20); // GWL_EXSTYLE
    style |= 0x20; // WS_EX_TRANSPARENT
    style |= 0x08000000; // WS_EX_NOACTIVATE
    style &= ~0x08; // Remove WS_EX_TOPMOST
    SetWindowLong(hwnd, -20, style);
}

public static void SetInteractiveMode(IntPtr hwnd) {
    SetParent(hwnd, IntPtr.Zero);
    
    int style = GetWindowLong(hwnd, -20); // GWL_EXSTYLE
    style &= ~0x20; // Remove WS_EX_TRANSPARENT
    style &= ~0x08000000; // Remove WS_EX_NOACTIVATE
    style |= 0x08; // Add WS_EX_TOPMOST
    SetWindowLong(hwnd, -20, style);
}
"@

if (-not ([System.Management.Automation.PSTypeName]"Win32.Win32UtilV4").Type) {
    Add-Type -MemberDefinition $signature -Name "Win32UtilV4" -Namespace "Win32" | Out-Null
}

# 2. Window Control & Startup Helper Functions
$deskbuddyWidth = 420
$global:deskbuddyMode = "wallpaper" # Default to wallpaper mode on startup

function Log-Debug ($msg) {
    $logPath = Join-Path $PSScriptRoot "agent_debug.log"
    $time = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    "[$time] $msg" | Out-File -FilePath $logPath -Append -Encoding utf8
}

function Get-DeskBuddyWindowHandle {
    Log-Debug "Searching for DeskBuddy window via C# helper..."
    $hwnd = [Win32.Win32UtilV4]::FindDeskBuddyWindow()
    Log-Debug "FindDeskBuddyWindow returned: $hwnd"
    return $hwnd
}

function Remove-WindowBorders ($hwnd) {
    $GWL_STYLE = -16
    $WS_POPUP = 0x80000000
    $WS_VISIBLE = 0x10000000
    
    # Cast to Int32 for SetWindowLong (expects signed 32-bit int)
    $style = [Convert]::ToInt32($WS_POPUP -bor $WS_VISIBLE)
    
    [Win32.Win32UtilV4]::SetWindowLong($hwnd, $GWL_STYLE, $style) | Out-Null

    # Force Windows to recalculate the frame bounds to remove the title bar
    $SWP_NOMOVE = 0x0002
    $SWP_NOSIZE = 0x0001
    $SWP_NOZORDER = 0x0004
    $SWP_FRAMECHANGED = 0x0020
    [Win32.Win32UtilV4]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, 0, 0, $SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_NOZORDER -bor $SWP_FRAMECHANGED) | Out-Null
}

function Start-DeskBuddyProcess {
    Log-Debug "Starting DeskBuddy process..."
    
    # Calculate bounds for fullscreen
    $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $w = $screen.Width
    $h = $screen.Height
    $x = 0
    $y = 0

    # Locate Edge Executable
    $edgePaths = @(
        "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        "C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        "msedge.exe"
    )
    $edgeExe = "msedge.exe"
    foreach ($path in $edgePaths) {
        if (Test-Path $path) {
            $edgeExe = $path
            break
        }
    }

    $htmlPath = Join-Path $PSScriptRoot "deskbuddy.html"
    $fileUrl = "file:///" + $htmlPath.Replace("\", "/")
    $profileDir = Join-Path $PSScriptRoot "EdgeProfile"

    Log-Debug "Launching Edge App mode: $edgeExe --app=$fileUrl"
    # Use --start-fullscreen to force Edge into native F11 fullscreen mode
    Start-Process $edgeExe -ArgumentList "--app=`"$fileUrl`"", "--start-fullscreen", "--user-data-dir=`"$profileDir`"" -NoNewWindow | Out-Null

    # Wait for window to load
    $hwnd = [IntPtr]::Zero
    for ($i = 0; $i -lt 50; $i++) {
        $hwnd = Get-DeskBuddyWindowHandle
        if ($hwnd -ne [IntPtr]::Zero) {
            break
        }
        Start-Sleep -Milliseconds 200
    }

    if ($hwnd -ne [IntPtr]::Zero) {
        Log-Debug "Window spawned successfully ($hwnd). Styling..."
        Remove-WindowBorders $hwnd
        
        # Apply initial wallpaper mode styles/parent since default is wallpaper
        [Win32.Win32UtilV4]::SetWallpaperMode($hwnd)
        $SWP_SHOWWINDOW = 0x0040
        $SWP_NOZORDER = 0x0004
        [Win32.Win32UtilV4]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $w, $h, $SWP_SHOWWINDOW -bor $SWP_NOZORDER) | Out-Null
        
        Log-Debug "Initial startup styling applied."
    } else {
        Log-Debug "Failed to find spawned window within timeout."
    }
}

function Switch-Mode ($targetMode) {
    $hwnd = Get-DeskBuddyWindowHandle
    if ($hwnd -eq [IntPtr]::Zero) {
        Start-DeskBuddyProcess
        # Wait a bit for window to fully load and register
        Start-Sleep -Milliseconds 500
        $hwnd = Get-DeskBuddyWindowHandle
        if ($hwnd -eq [IntPtr]::Zero) { return }
    }

    Log-Debug "Switching mode to: $targetMode"
    
    # Write mode to file for JS polling bridge
    $modeScript = "applyMode(`"$targetMode`");"
    $modeScript | Out-File -FilePath (Join-Path $PSScriptRoot "mode.js") -Encoding utf8
    
    if ($targetMode -eq "wallpaper") {
        # 1. Reparent and apply styles
        [Win32.Win32UtilV4]::SetWallpaperMode($hwnd)
        Remove-WindowBorders $hwnd
        
        # 2. Resize to full virtual screen size
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $w = $screen.Width
        $h = $screen.Height
        
        $SWP_SHOWWINDOW = 0x0040
        $SWP_NOZORDER = 0x0004
        [Win32.Win32UtilV4]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $w, $h, $SWP_SHOWWINDOW -bor $SWP_NOZORDER) | Out-Null
        
        $global:deskbuddyMode = "wallpaper"
        Log-Debug "Mode switched to wallpaper."
    } else {
        # 1. Restore parent and style flags
        [Win32.Win32UtilV4]::SetInteractiveMode($hwnd)
        Remove-WindowBorders $hwnd
        
        # 2. Resize to full virtual screen size (interactive overlay)
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $w = $screen.Width
        $h = $screen.Height
        
        $HWND_TOPMOST = [IntPtr]-1
        $SWP_SHOWWINDOW = 0x0040
        [Win32.Win32UtilV4]::SetWindowPos($hwnd, $HWND_TOPMOST, 0, 0, $w, $h, $SWP_SHOWWINDOW) | Out-Null
        
        $global:deskbuddyMode = "interactive"
        Log-Debug "Mode switched to interactive."
    }
    
    Update-ContextMenuCheckmarks
}

function Toggle-DeskBuddyWindow {
    if ($global:deskbuddyMode -eq "interactive") {
        Switch-Mode "wallpaper"
    } else {
        Switch-Mode "interactive"
    }
}

# 3. Check Mutex to prevent multiple Tray Agents
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\DeskBuddyTrayAgent", [ref]$createdNew)
if (-not $createdNew) {
    Log-Debug "Toggling from secondary instance launch..."
    Toggle-DeskBuddyWindow
    exit
}

Log-Debug "Tray Agent started (Primary Instance)."

# 4. Weather & Icon Helper Functions
$global:currentHIcon = [IntPtr]::Zero

function Get-WeatherCodeDescription ($code) {
    $weatherCodes = @{
        0 = 'Clear sky'; 1 = 'Mainly clear'; 2 = 'Partly cloudy'; 3 = 'Overcast'
        45 = 'Fog'; 48 = 'Depositing rime fog'
        51 = 'Light drizzle'; 53 = 'Moderate drizzle'; 55 = 'Dense drizzle'
        61 = 'Slight rain'; 63 = 'Moderate rain'; 65 = 'Heavy rain'
        71 = 'Slight snow'; 75 = 'Heavy snow'
        80 = 'Slight rain showers'; 82 = 'Violent rain'
        95 = 'Thunderstorm'
    }
    if ($weatherCodes.ContainsKey($code)) { return $weatherCodes[$code] }
    return "Sunny"
}

function Create-TextIcon ($text, $outHIcon) {
    # Check if light theme is active
    $regPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"
    $isLightTheme = $false
    if (Test-Path $regPath) {
        $themeVal = Get-ItemProperty -Path $regPath -Name "SystemUsesLightTheme" -ErrorAction SilentlyContinue
        if ($themeVal -and $themeVal.SystemUsesLightTheme -eq 1) {
            $isLightTheme = $true
        }
    }

    $bmp = New-Object System.Drawing.Bitmap 16, 16
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::SingleBitPerPixelGridFit
    
    $fontSize = if ($text.Length -gt 2) { 7.5 } else { 8.5 }
    $font = New-Object System.Drawing.Font("Segoe UI", [float]$fontSize, [System.Drawing.FontStyle]::Bold)
    
    $color = if ($isLightTheme) { [System.Drawing.Color]::Black } else { [System.Drawing.Color]::White }
    $brush = New-Object System.Drawing.SolidBrush ($color)
    
    $g.Clear([System.Drawing.Color]::Transparent)
    
    $size = $g.MeasureString($text, $font)
    $x = (16 - $size.Width) / 2
    $y = (16 - $size.Height) / 2 + 1
    
    $g.DrawString($text, $font, $brush, $x, $y)
    
    $hIcon = $bmp.GetHicon()
    $icon = [System.Drawing.Icon]::FromHandle($hIcon)
    
    $outHIcon.Value = $hIcon
    
    $brush.Dispose()
    $font.Dispose()
    $g.Dispose()
    $bmp.Dispose()
    
    return $icon
}

function Update-WeatherIcon {
    $temp = "--"
    $desc = "Loading Weather..."
    $city = "Detecting Location"

    try {
        $lat = 37.9838
        $lon = 23.7275
        $city = "Athens"

        $geoRes = Invoke-RestMethod -Uri "https://ipapi.co/json/" -ErrorAction SilentlyContinue
        if ($geoRes -and $geoRes.latitude -and $geoRes.longitude) {
            $lat = $geoRes.latitude
            $lon = $geoRes.longitude
            $city = if ($geoRes.city) { $geoRes.city } else { "My Location" }
        }

        $weatherUrl = "https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&current_weather=true"
        $weatherRes = Invoke-RestMethod -Uri $weatherUrl
        if ($weatherRes -and $weatherRes.current_weather) {
            $tempVal = [Math]::Round($weatherRes.current_weather.temperature)
            $temp = "$tempVal"
            $code = $weatherRes.current_weather.weathercode
            $desc = Get-WeatherCodeDescription -code $code
        }
    } catch {
        # Suppress errors to avoid breaking background thread
    }

    $newHIcon = [IntPtr]::Zero
    $icon = Create-TextIcon -text $temp -outHIcon ([ref]$newHIcon)
    
    $oldHIcon = $global:currentHIcon
    $global:currentHIcon = $newHIcon

    $global:notifyIcon.Icon = $icon
    $global:notifyIcon.Text = "${city}: ${temp}°C, ${desc}`nClick to toggle DeskBuddy"
    
    if ($oldHIcon -ne [IntPtr]::Zero) {
        [Win32.Win32UtilV4]::DestroyIcon($oldHIcon) | Out-Null
    }
}

# 5. Initialize NotifyIcon & Context Menu
$global:notifyIcon = New-Object System.Windows.Forms.NotifyIcon
$global:notifyIcon.Text = "DeskBuddy"
$global:notifyIcon.Visible = $true

$global:notifyIcon.add_Click({
    param($sender, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
        Log-Debug "Tray icon Left-Clicked."
        Toggle-DeskBuddyWindow
    }
})

$contextMenu = New-Object System.Windows.Forms.ContextMenuStrip

$global:menuItemDeskBuddy = $contextMenu.Items.Add("Interactive DeskBuddy Mode")
$global:menuItemDeskBuddy.add_Click({
    Switch-Mode "interactive"
})

$global:menuItemWallpaper = $contextMenu.Items.Add("Desktop Wallpaper Mode")
$global:menuItemWallpaper.add_Click({
    Switch-Mode "wallpaper"
})

function Update-ContextMenuCheckmarks {
    if ($global:menuItemDeskBuddy -and $global:menuItemWallpaper) {
        $global:menuItemDeskBuddy.Checked = ($global:deskbuddyMode -eq "interactive")
        $global:menuItemWallpaper.Checked = ($global:deskbuddyMode -eq "wallpaper")
    }
}

$contextMenu.Items.Add("-") | Out-Null

$refreshItem = $contextMenu.Items.Add("Refresh Weather")
$refreshItem.add_Click({
    Log-Debug "Context Menu: Refresh Weather clicked."
    Update-WeatherIcon
})

$contextMenu.Items.Add("-") | Out-Null

$exitItem = $contextMenu.Items.Add("Exit")
$exitItem.add_Click({
    Log-Debug "Context Menu: Exit clicked. Exiting..."
    $hwnd = Get-DeskBuddyWindowHandle
    if ($hwnd -ne [IntPtr]::Zero) {
        [Win32.Win32UtilV4]::PostMessage($hwnd, 0x0010, 0, 0) | Out-Null
    }
    
    # Clean up mode.js state
    Remove-Item -Path (Join-Path $PSScriptRoot "mode.js") -Force -ErrorAction SilentlyContinue
    
    $global:notifyIcon.Visible = $false
    $global:notifyIcon.Dispose()
    
    if ($global:currentHIcon -ne [IntPtr]::Zero) {
        [Win32.Win32UtilV4]::DestroyIcon($global:currentHIcon) | Out-Null
    }
    
    Log-Debug "Tray Agent terminated."
    [System.Windows.Forms.Application]::Exit()
})

$global:notifyIcon.ContextMenuStrip = $contextMenu

# 6. Set up Weather Update Timer (every 15 minutes)
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 15 * 60 * 1000
$timer.add_Tick({
    Update-WeatherIcon
})
$timer.Start()

Update-WeatherIcon
Switch-Mode "wallpaper" # Show as desktop wallpaper on start

[System.Windows.Forms.Application]::Run()
