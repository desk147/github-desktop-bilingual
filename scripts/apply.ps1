[CmdletBinding()]
param(
  [string]$AppPath,
  [string]$BuildDir,
  [switch]$NoRestart
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

function Test-AppDir {
  param([string]$Path)
  if (-not $Path) { return $false }
  return (Test-Path -LiteralPath (Join-Path $Path 'main.js')) -and (Test-Path -LiteralPath (Join-Path $Path 'renderer.js'))
}

function Find-AppDir {
  $candidates = @()
  if ($env:GITHUB_DESKTOP_APP) { $candidates += $env:GITHUB_DESKTOP_APP }

  try {
    $shell = New-Object -ComObject WScript.Shell
    $roots = @(
      (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'),
      (Join-Path $env:USERPROFILE 'Desktop'),
      (Join-Path $env:PUBLIC 'Desktop')
    )
    foreach ($root in $roots) {
      if (-not (Test-Path -LiteralPath $root)) { continue }
      $links = Get-ChildItem -LiteralPath $root -Recurse -File -Filter '*.lnk' -ErrorAction SilentlyContinue | Where-Object { $_.Name -like '*GitHub Desktop*' }
      foreach ($link in $links) {
        $shortcut = $shell.CreateShortcut($link.FullName)
        if ($shortcut.WorkingDirectory) { $candidates += (Join-Path $shortcut.WorkingDirectory 'resources\app') }
        if ($shortcut.TargetPath) {
          $targetDir = Split-Path -Parent $shortcut.TargetPath
          $candidates += (Join-Path $targetDir 'app-3.5.12\resources\app')
        }
      }
    }
  } catch {
    # shortcut discovery is best-effort
  }

  if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA 'GitHubDesktop\app-3.5.12\resources\app') }
  if ($env:ProgramData) {
    $programDataRoots = Get-ChildItem -LiteralPath $env:ProgramData -Directory -ErrorAction SilentlyContinue
    foreach ($folder in $programDataRoots) {
      $candidates += (Join-Path $folder.FullName 'GitHubDesktop\app-3.5.12\resources\app')
    }
  }

  foreach ($candidate in $candidates) {
    if (Test-AppDir $candidate) { return (Resolve-Path -LiteralPath $candidate).Path }
  }
  return $null
}

$AppPath = if ($AppPath) { (Resolve-Path -LiteralPath $AppPath).Path } else { Find-AppDir }
if (-not $AppPath -or -not (Test-AppDir $AppPath)) {
  throw 'GitHub Desktop 3.5.12 resources/app was not found. Pass -AppPath "<...>\app-3.5.12\resources\app".'
}
if (-not $BuildDir) { $BuildDir = Join-Path $repoRoot 'build' }
$BuildDir = (Resolve-Path -LiteralPath $BuildDir).Path
foreach ($name in @('main.js', 'renderer.js')) {
  if (-not (Test-Path -LiteralPath (Join-Path $BuildDir $name))) {
    throw "Build file missing: $(Join-Path $BuildDir $name). Run scripts/build-bilingual.js first."
  }
}

$resourcesDir = Split-Path -Parent $AppPath
$versionDir = Split-Path -Parent $resourcesDir
$desktopRoot = Split-Path -Parent $versionDir
$launcher = Join-Path $desktopRoot 'GitHubDesktop.exe'
$backupDir = Join-Path $resourcesDir 'app-bilingual-backup-3.5.12'

$rendererText = [System.IO.File]::ReadAllText((Join-Path $AppPath 'renderer.js'), [System.Text.Encoding]::UTF8)
if ($rendererText.Contains('Current repository / 当前仓库') -or $rendererText.Contains('Publish repository / 发布仓库')) {
  throw 'This app already looks like a bilingual build. Use scripts/restore.ps1 before applying again.'
}
if (Test-Path -LiteralPath $backupDir) {
  throw "Backup already exists: $backupDir. Restore the original files first; refusing to overwrite the backup."
}

Get-Process -Name GitHubDesktop -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $AppPath 'main.js') -Destination (Join-Path $backupDir 'main.js')
Copy-Item -LiteralPath (Join-Path $AppPath 'renderer.js') -Destination (Join-Path $backupDir 'renderer.js')
@'
Original English GitHub Desktop 3.5.12 files.
Restore with scripts/restore.ps1, or copy these two files back to ..\app.
'@ | Set-Content -LiteralPath (Join-Path $backupDir 'README.txt') -Encoding ASCII

Copy-Item -LiteralPath (Join-Path $BuildDir 'main.js') -Destination (Join-Path $AppPath 'main.js') -Force
Copy-Item -LiteralPath (Join-Path $BuildDir 'renderer.js') -Destination (Join-Path $AppPath 'renderer.js') -Force

Write-Host "Applied bilingual UI files to $AppPath"
Write-Host "Backup: $backupDir"

if (-not $NoRestart) {
  $oldElectron = $env:ELECTRON_RUN_AS_NODE
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  Start-Process -FilePath $launcher -WorkingDirectory $versionDir
  if ($null -ne $oldElectron) { $env:ELECTRON_RUN_AS_NODE = $oldElectron }
  Start-Sleep -Seconds 10
  if (-not (Get-Process -Name GitHubDesktop -ErrorAction SilentlyContinue)) {
    Copy-Item -LiteralPath (Join-Path $backupDir 'main.js') -Destination (Join-Path $AppPath 'main.js') -Force
    Copy-Item -LiteralPath (Join-Path $backupDir 'renderer.js') -Destination (Join-Path $AppPath 'renderer.js') -Force
    throw 'GitHub Desktop did not start after applying the patch. Original files were restored.'
  }
  Write-Host 'GitHub Desktop restarted. Check the window for English / Chinese labels.'
} else {
  Write-Host 'Skipped restart (-NoRestart).'
}
