param([string]$OutDir = (Join-Path $PSScriptRoot 'build'))
$ErrorActionPreference = 'Stop'
$vcvars = 'C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path -LiteralPath $vcvars)) {
  $vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
  if (Test-Path -LiteralPath $vswhere) {
    $install = (& $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath | Select-Object -First 1)
    if ($install) { $vcvars = Join-Path $install 'VC\Auxiliary\Build\vcvars64.bat' }
  }
}
if (-not (Test-Path -LiteralPath $vcvars)) { throw 'MSVC vcvars64.bat was not found' }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$src = Join-Path $PSScriptRoot 'lux-dxr-probe.cpp'
$exe = Join-Path (Resolve-Path $OutDir) 'lux-dxr-probe.exe'
$obj = Join-Path (Resolve-Path $OutDir) 'lux-dxr-probe.obj'
$cmd = "call `"$vcvars`" >nul && cl /nologo /utf-8 /std:c++17 /O2 /EHsc /DUNICODE /D_UNICODE `"$src`" /Fe:`"$exe`" /Fo:`"$obj`" /link d3d12.lib dxgi.lib"
& cmd.exe /d /s /c $cmd
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output $exe
