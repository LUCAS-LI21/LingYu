# 把真实控制台会话（标题栏 + 实际命令输出）截成 PNG，用于 docs/evidence。
# 用法：pwsh -File scripts/evidence/lib/capture-console.ps1 -Title "..." -Body scripts/evidence/bodies/e01-compose.ps1 -OutPng docs/evidence/E01-docker-compose-ps/screenshot.png
param(
  [Parameter(Mandatory = $true)][string]$Title,
  [Parameter(Mandatory = $true)][string]$Body,
  [Parameter(Mandatory = $true)][string]$OutPng,
  [int]$Cols = 120,
  [int]$Rows = 40,
  [int]$FontSize = 20,
  [int]$TimeoutSec = 600,
  [ValidateSet('cmd', 'wt')][string]$HostKind = 'cmd'
)

$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$tmp = Join-Path $root '.verify_tmp\console'
New-Item -ItemType Directory -Force $tmp | Out-Null
New-Item -ItemType Directory -Force (Split-Path -Parent $OutPng) | Out-Null

$id = [guid]::NewGuid().ToString('N')
$ready = Join-Path $tmp "$id.ready"
$wrapper = Join-Path $tmp "$id.ps1"

$titleEsc = $Title.Replace("'", "''")
$bodyTemp = Join-Path $tmp "$id-body.ps1"
# Windows PowerShell 5.1 按 ANSI 读取无 BOM 脚本，中文会被拆坏；统一转成 UTF-8 BOM
$bodyText = [System.IO.File]::ReadAllText((Resolve-Path $Body).Path, [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllText($bodyTemp, $bodyText, (New-Object System.Text.UTF8Encoding($true)))
$bodyEsc = $bodyTemp.Replace("'", "''")
$readyEsc = $ready.Replace("'", "''")

$wrapperText = @"
`$ErrorActionPreference = 'Continue'
`$Host.UI.RawUI.WindowTitle = '$titleEsc'
try {
  Add-Type @'
using System;
using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
public struct CONSOLE_FONT_INFO_EX {
  public uint cbSize;
  public uint nFont;
  public short dwFontSizeX;
  public short dwFontSizeY;
  public int FontFamily;
  public int FontWeight;
  [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string FaceName;
}
public class ConsoleFont {
  [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr GetStdHandle(int nStdHandle);
  [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetCurrentConsoleFontEx(IntPtr hConsoleOutput, bool bMaximumWindow, ref CONSOLE_FONT_INFO_EX lpConsoleCurrentFontEx);
}
'@
  `$f = New-Object CONSOLE_FONT_INFO_EX
  `$f.cbSize = [Runtime.InteropServices.Marshal]::SizeOf(`$f)
  `$f.FaceName = 'Consolas'
  `$f.dwFontSizeX = 0
  `$f.dwFontSizeY = $FontSize
  `$f.FontFamily = 54
  `$f.FontWeight = 400
  `$h = [ConsoleFont]::GetStdHandle(-11)
  [ConsoleFont]::SetCurrentConsoleFontEx(`$h, `$false, [ref]`$f) | Out-Null
} catch { }
try {
  `$raw = `$Host.UI.RawUI
  `$raw.BufferSize = New-Object System.Management.Automation.Host.Size(240, 4000)
  `$raw.WindowSize = New-Object System.Management.Automation.Host.Size($Cols, $Rows)
} catch { }
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Clear-Host
& '$bodyEsc'
Start-Sleep -Milliseconds 1200
Set-Content -Path '$readyEsc' -Value 'ready' -Encoding ascii
`$deadline = (Get-Date).AddSeconds(30)
while ((Get-Date) -lt `$deadline) { Start-Sleep -Seconds 1 }
"@
[System.IO.File]::WriteAllText($wrapper, $wrapperText, (New-Object System.Text.UTF8Encoding($true)))

# 用 cmd 作为外层宿主，确保窗口由 conhost 创建；直接启动 powershell 会被默认终端
# （Windows Terminal）接管，窗口标题不可控且 PrintWindow 可能抓到黑屏。
$launcher = Join-Path $tmp "$id.cmd"
@"
@echo off
title $Title
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$wrapper"
"@ | Set-Content -Path $launcher -Encoding ascii

if ($HostKind -eq 'wt') {
  # -w new 强制新窗口；默认终端在已有标签页里打开时，顶层窗口标题不是本会话标题
  $proc = Start-Process wt.exe -ArgumentList @(
    '-w', 'new', '--title', $Title, 'cmd.exe', '/c', $launcher
  ) -PassThru
} else {
  $proc = Start-Process cmd.exe -ArgumentList @('/c', $launcher) -PassThru
}

$deadline = (Get-Date).AddSeconds($TimeoutSec)
while (-not (Test-Path $ready)) {
  if ((Get-Date) -gt $deadline) { break }
  Start-Sleep -Milliseconds 300
}

Start-Sleep -Milliseconds 1200

Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class EvidenceWindow {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  public static IntPtr FindByTitle(string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h)) return true;
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, 512);
      if (sb.ToString() == title) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@

$hwnd = [EvidenceWindow]::FindByTitle($Title)
if ($hwnd -eq [IntPtr]::Zero) {
  & taskkill /PID $proc.Id /T /F 2>$null | Out-Null
  throw "未找到窗口：$Title"
}

[EvidenceWindow]::ShowWindow($hwnd, 9) | Out-Null
[EvidenceWindow]::SetForegroundWindow($hwnd) | Out-Null
# Windows Terminal 不接受控制台 API 的 WindowSize，直接改顶层窗口尺寸，避免表格被裁切
[EvidenceWindow]::MoveWindow($hwnd, 16, 16, 1500, 820, $true) | Out-Null
Start-Sleep -Milliseconds 900

$rect = New-Object EvidenceWindow+RECT
[EvidenceWindow]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
$w = $rect.Right - $rect.Left
$h = $rect.Bottom - $rect.Top
if ($w -lt 400 -or $h -lt 200) { throw "窗口尺寸异常：${w}x${h}" }

$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc()
$ok = [EvidenceWindow]::PrintWindow($hwnd, $dc, 2)
$g.ReleaseHdc($dc)
$bmp.Save($OutPng, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose()
$bmp.Dispose()

# 截图进程是 cmd，真正的死循环在子 powershell 里；必须结束整棵进程树，
# 否则每截一张图都会留下一个占着窗口的 powershell。
& taskkill /PID $proc.Id /T /F 2>$null | Out-Null
Write-Output "captured=$ok path=$OutPng size=${w}x${h}"
