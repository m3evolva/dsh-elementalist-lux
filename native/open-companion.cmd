@echo off
pushd "%~dp0"
powershell.exe -NoProfile -Command "Start-Process -FilePath '.\build\lux-native-runtime.exe' -ArgumentList '--window --form Storm --clip Idle1 --width 640 --height 640 --vfx mounted' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden"
popd
