param([string]$OutDir = (Join-Path $PSScriptRoot 'build'))
$ErrorActionPreference = 'Stop'
$vcvars = 'C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path -LiteralPath $vcvars)) { throw 'MSVC vcvars64.bat was not found' }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$resolved = Resolve-Path $OutDir
$src = Join-Path $PSScriptRoot 'lux-gl-probe.cpp'
$exe = Join-Path $resolved 'lux-gl-probe.exe'
$obj = Join-Path $resolved 'lux-gl-probe.obj'
$cmd = "call `"$vcvars`" >nul && cl /nologo /utf-8 /std:c++17 /O2 /EHsc `"$src`" /Fe:`"$exe`" /Fo:`"$obj`" /link opengl32.lib user32.lib gdi32.lib"
& cmd.exe /d /s /c $cmd
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output $exe
