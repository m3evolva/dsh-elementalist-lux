param([int]$PollMs=1500,[switch]$Once)
# R37 Windows SMTC presence probe for Lux's music auto-dance.
# Reads only each media session's playback enum and source app id. It never
# reads audio samples, titles, artists, lyrics, microphone input or files, and
# never changes transport state. Output is one compact JSON object per line.
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
})[0]
function Wait-WinRt($operation,[Type]$type){
  $task=$asTask.MakeGenericMethod($type).Invoke($null,@($operation));$task.Wait(-1)|Out-Null;$task.Result
}
$manager=$null
while($true){
  try{
    if(-not $manager){$manager=Wait-WinRt ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])}
    $rows=@()
    foreach($session in $manager.GetSessions()){
      try{
        $info=$session.GetPlaybackInfo()
        $rows+=@{app=[string]$session.SourceAppUserModelId;status=[string]$info.PlaybackStatus}
      }catch{
        $rows+=@{app=[string]$session.SourceAppUserModelId;status='Unknown'}
      }
    }
    $payload=[ordered]@{ok=$true;at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();sessions=@($rows)}
  }catch{
    $payload=[ordered]@{ok=$false;at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();error=[string]$_.Exception.Message;sessions=@()}
    $manager=$null
  }
  [Console]::Out.WriteLine(($payload|ConvertTo-Json -Compress -Depth 4))
  [Console]::Out.Flush()
  if($Once){break}
  Start-Sleep -Milliseconds ([Math]::Max(200,[Math]::Min(10000,$PollMs)))
}
