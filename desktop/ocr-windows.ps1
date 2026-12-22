param([Parameter(Mandatory=$true)][string]$ImagePath)
# R34 local-only OCR for Lux's on-demand active-window look. Windows.Media.Ocr
# performs recognition on this machine. This helper never opens the network,
# never writes beside the image, and emits only one JSON object on stdout.
$ErrorActionPreference='Stop'
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  [Console]::OutputEncoding=[System.Text.Encoding]::UTF8
  $null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
  $null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
  $null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
  $null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
  $asTaskGeneric=([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
    $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
  })[0]
  function Await-Result($operation,[Type]$type) {
    $task=$asTaskGeneric.MakeGenericMethod($type).Invoke($null,@($operation))
    $task.Wait(-1)|Out-Null
    $task.Result
  }
  $file=Await-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ImagePath)) ([Windows.Storage.StorageFile])
  $stream=Await-Result ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  try {
    $decoder=Await-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap=Await-Result ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $preferred=New-Object Windows.Globalization.Language 'zh-Hans-CN'
    $engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($preferred)
    if(-not $engine){$engine=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()}
    if(-not $engine){throw 'No Windows OCR recognizer is installed.'}
    $result=Await-Result ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $lines=@()
    foreach($line in $result.Lines){$lines+=($line.Words | ForEach-Object {$_.Text}) -join ' '}
    $payload=[ordered]@{ok=$true;language=$engine.RecognizerLanguage.LanguageTag;width=$decoder.PixelWidth;height=$decoder.PixelHeight;text=[string]$result.Text;lines=$lines}
  } finally { $stream.Dispose() }
} catch {
  $payload=[ordered]@{ok=$false;error=[string]$_.Exception.Message}
}
$payload | ConvertTo-Json -Compress -Depth 4
