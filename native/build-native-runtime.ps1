$ErrorActionPreference='Stop'
$vcvars='C:\Program Files (x86)\Microsoft Visual Studio\18\BuildTools\VC\Auxiliary\Build\vcvars64.bat'
if(-not(Test-Path -LiteralPath $vcvars)){throw 'MSVC vcvars64.bat missing'}
$out=Join-Path $PSScriptRoot 'build'; New-Item -ItemType Directory -Force $out|Out-Null
$obj=Join-Path $out 'native-runtime-obj'; New-Item -ItemType Directory -Force $obj|Out-Null
$rt=Join-Path $PSScriptRoot 'runtime'
$dxc='C:\Program Files (x86)\Windows Kits\10\bin\10.0.26100.0\x64\dxc.exe'
if(-not(Test-Path -LiteralPath $dxc)){throw 'Windows SDK DXC 1.9 (10.0.26100.0 x64) missing'}
$dxil=Join-Path $PSScriptRoot 'assets\runtime\lux-rt.dxil'
& $dxc -T lib_6_3 -O3 -Fo $dxil (Join-Path $PSScriptRoot 'runtime\shaders\lux_rt.hlsl')
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
$exe=Join-Path $out 'lux-native-runtime.exe'
$sources=@('lux_engine.cpp','lux_animation.cpp','lux_vfx.cpp','lux_main.cpp') | ForEach-Object { Join-Path $rt $_ }
$args=@('/nologo','/utf-8','/std:c++17','/O2','/EHsc','/D_CRT_SECURE_NO_WARNINGS','/W3','/I'+$rt) + $sources + @('/Fe:'+$exe,'/Fo:'+$obj+'\','/link','d3d12.lib','dxgi.lib','d3dcompiler.lib','dcomp.lib','user32.lib')
$cmd="call `"$vcvars`" >nul && cl " + ($args -join ' ')
& cmd.exe /d /s /c $cmd
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
Write-Output $exe
