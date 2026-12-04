# Cobalt installer for Windows. No admin rights needed.
#   Install:    powershell -ExecutionPolicy Bypass -File install.ps1
#   Uninstall:  powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall
# Uses dist\cobalt.exe when it has been built (no Node.js needed); otherwise runs Cobalt with Node.js.
param(
  [string]$Exe,
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Cobalt'),
  [switch]$NoModifyPath,
  [switch]$NoFileAssoc,
  [switch]$Uninstall
)
$ErrorActionPreference = 'Stop'
if ($InstallDir -match '[;%]') { Write-Output 'The install folder name cannot contain ; or %'; exit 1 }
$InstallDir = [IO.Path]::GetFullPath($InstallDir)
$binDir = Join-Path $InstallDir 'bin'
$marker = Join-Path $InstallDir '.cobalt-install'  # only folders with this marker are ever deleted
$classes = 'HKCU:\Software\Classes'

function Update-ExplorerIcons {
  Add-Type -Namespace Cobalt -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern void SHChangeNotify(int e, int f, System.IntPtr a, System.IntPtr b);'
  [Cobalt.Shell]::SHChangeNotify(0x08000000, 0, [IntPtr]::Zero, [IntPtr]::Zero)
}

# Read and write the user PATH exactly as stored, so entries like %USERPROFILE%\bin stay as they are.
function Get-UserPathEntries {
  $raw = (Get-Item HKCU:\Environment).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
  return @($raw -split ';' | Where-Object { $_ })
}
function Set-UserPathEntries([string[]]$entries) {
  Set-ItemProperty HKCU:\Environment -Name Path -Value ($entries -join ';') -Type ExpandString
  # Tell Windows the environment changed, so new terminals see it
  Add-Type -Namespace Cobalt -Name Env -MemberDefinition '[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern System.IntPtr SendMessageTimeout(System.IntPtr h, uint m, System.UIntPtr w, string l, uint f, uint t, out System.UIntPtr r);'
  $result = [UIntPtr]::Zero
  [Cobalt.Env]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$result) | Out-Null
}

if ($Uninstall) {
  # Clean up PATH and the file association first, so a failed delete can simply be retried
  $entries = Get-UserPathEntries
  if ($entries -contains $binDir) { Set-UserPathEntries ($entries | Where-Object { $_ -ne $binDir }) }
  if ((Get-ItemProperty "$classes\.cbt" -ErrorAction SilentlyContinue).'(default)' -eq 'Cobalt.Program') {
    Remove-Item -Recurse -Force "$classes\.cbt", "$classes\Cobalt.Program"
    Update-ExplorerIcons
  }
  if (-not (Test-Path $marker)) { Write-Output "Cobalt is not installed in $InstallDir"; exit 1 }
  Remove-Item -Recurse -Force $InstallDir
  Write-Output 'Cobalt was uninstalled.'
  exit 0
}

# 1. Use the standalone cobalt.exe if there is one, otherwise Node.js
$source = $PSScriptRoot
if (-not $Exe -and (Test-Path (Join-Path $source 'dist\cobalt.exe'))) { $Exe = Join-Path $source 'dist\cobalt.exe' }
if ($Exe) {
  if (-not (Test-Path $Exe)) { Write-Output "Can't find $Exe"; exit 1 }
  $Exe = (Resolve-Path $Exe).Path
} else {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) {
    Write-Output 'Cobalt needs Node.js (version 18 or newer). Install it, then run this again:'
    Write-Output '  winget install OpenJS.NodeJS.LTS'
    exit 1
  }
  $major = [int]((& node --version).TrimStart('v').Split('.')[0])
  if ($major -lt 18) { Write-Output "Cobalt needs Node.js 18 or newer (you have $(& node --version))."; exit 1 }
  if (-not (Test-Path (Join-Path $source 'src\cli.js'))) { Write-Output 'Run this script from inside the Cobalt folder.'; exit 1 }
}

# 2. Copy Cobalt into place
if ((Test-Path $InstallDir) -and (Get-ChildItem $InstallDir -Force | Select-Object -First 1) -and -not (Test-Path $marker)) {
  Write-Output "$InstallDir already has other files in it. Pick an empty folder with -InstallDir."
  exit 1
}
New-Item -ItemType Directory -Force $binDir | Out-Null
Set-Content -Encoding ascii $marker 'Cobalt install folder'
foreach ($item in 'src', 'assets', 'examples', 'DOCS.md', 'README.md', 'package.json') {
  $path = Join-Path $source $item
  if (Test-Path $path) { Copy-Item -Recurse -Force $path $InstallDir }
}
if ($Exe) {
  $target = Join-Path $binDir 'cobalt.exe'
  if ($Exe -ne $target) { Copy-Item -Force $Exe $target }
  Remove-Item -Force (Join-Path $binDir 'cobalt.cmd') -ErrorAction SilentlyContinue
  $run = "`"%~dp0cobalt.exe`" %*"
  $icon = "`"$target`",0"
} else {
  Set-Content -Encoding ascii (Join-Path $binDir 'cobalt.cmd') "@echo off`r`nnode `"%~dp0..\src\cli.js`" %*"
  $run = "node `"%~dp0..\src\cli.js`" %*"
  $icon = "`"$InstallDir\assets\cobalt.ico`""
}
Set-Content -Encoding ascii (Join-Path $binDir 'cobalt-open.cmd') "@echo off`r`n$run`r`nif errorlevel 1 (echo. & pause)"

# 3. Make the `cobalt` command available everywhere
if (-not $NoModifyPath) {
  $entries = Get-UserPathEntries
  if ($entries -notcontains $binDir) { Set-UserPathEntries ($entries + $binDir) }
  $env:Path = "$env:Path;$binDir"
}

# 4. Show the Cobalt logo on .cbt files, and run them on double-click
if (-not $NoFileAssoc) {
  New-Item -Force "$classes\.cbt" -Value 'Cobalt.Program' | Out-Null
  New-Item -Force "$classes\Cobalt.Program" -Value 'Cobalt Program' | Out-Null
  New-Item -Force "$classes\Cobalt.Program\DefaultIcon" -Value $icon | Out-Null
  New-Item -Force "$classes\Cobalt.Program\shell\open\command" -Value "`"$binDir\cobalt-open.cmd`" `"%1`"" | Out-Null
  Update-ExplorerIcons
}

Write-Output ''
Write-Output "Cobalt installed to $InstallDir"
Write-Output 'Open a NEW terminal and try:'
Write-Output '  cobalt --version'
if (Test-Path "$InstallDir\examples") { Write-Output "  cobalt `"$InstallDir\examples\portfolio.cbt`"" }
