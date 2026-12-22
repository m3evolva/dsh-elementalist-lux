$ErrorActionPreference='Stop'
$vcvars='C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
if(-not(Test-Path -LiteralPath $vcvars)){throw 'MSVC vcvars64.bat missing'}
$out=Join-Path $PSScriptRoot 'build';New-Item -ItemType Directory -Force $out|Out-Null
$src=Join-Path $PSScriptRoot 'lux-d3d12-vfxbillboard.cpp';$exe=Join-Path $out 'lux-d3d12-vfxbillboard.exe';$obj=Join-Path $out 'lux-d3d12-vfxbillboard.obj'
& cmd.exe /d /s /c "call `"$vcvars`" >nul && cl /nologo /utf-8 /std:c++17 /O2 /EHsc `"$src`" /Fe:`"$exe`" /Fo:`"$obj`" /link d3d12.lib dxgi.lib d3dcompiler.lib"
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE};Write-Output $exe


