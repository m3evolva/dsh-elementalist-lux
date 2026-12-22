param([string]$OutDir = (Join-Path $PSScriptRoot 'build'))
$ErrorActionPreference = 'Stop'
$vcvars = 'C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
if (-not (Test-Path -LiteralPath $vcvars)) { throw 'MSVC vcvars64.bat was not found' }
New-Item -ItemType Directory -Force $OutDir | Out-Null
$resolved = Resolve-Path $OutDir
$src = Join-Path $PSScriptRoot 'lux-vulkan-smoke.cpp'
$include = Join-Path $PSScriptRoot 'third_party\vulkan-headers\include'
$exe = Join-Path $resolved 'lux-vulkan-smoke.exe'
$obj = Join-Path $resolved 'lux-vulkan-smoke.obj'
& cmd.exe /d /s /c "call `"$vcvars`" >nul && cl /nologo /utf-8 /std:c++17 /O2 /EHsc /I`"$include`" `"$src`" /Fe:`"$exe`" /Fo:`"$obj`" /link user32.lib"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Output $exe
