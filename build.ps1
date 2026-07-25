$html = Get-Content deskbuddy.html -Raw
$css = Get-Content deskbuddy.css -Raw
$js = Get-Content deskbuddy.js -Raw

$html = $html -replace '(?s)<link rel="stylesheet"[^>]+deskbuddy\.css">', "<style>`n$css`n</style>"
$html = $html -replace '(?s)<script src="deskbuddy\.js"></script>', "<script>`n$js`n</script>"

Set-Content app_bundled.html $html -Encoding UTF8

taskkill /F /IM DeskBuddy.exe 2>$null

$iconArg = ""
if (Test-Path "icon.ico") {
    $iconArg = "/win32icon:icon.ico"
}

C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /target:winexe $iconArg /out:DeskBuddy.exe /reference:Microsoft.Web.WebView2.Core.dll /reference:Microsoft.Web.WebView2.WinForms.dll /resource:app_bundled.html /resource:Microsoft.Web.WebView2.Core.dll /resource:Microsoft.Web.WebView2.WinForms.dll /resource:WebView2Loader.dll DeskBuddy.cs


Start-Process .\DeskBuddy.exe
