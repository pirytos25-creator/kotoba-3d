# Japońskie głosy Windows (OneCore) -> WAV. Działa lokalnie, nic nie wysyła.
param([string]$Cases, [string]$Out)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.DataReader, Windows.Storage.Streams, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Operation($operation, [type]$type) {
    $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation)); $task.Wait(); $task.Result
}
$voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object { $_.Language -eq 'ja-JP' }
if (-not $voices) { Write-Error 'Brak japońskiego głosu w Windows'; exit 1 }
New-Item -ItemType Directory -Force $Out | Out-Null
$items = Get-Content $Cases -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($voice in $voices) {
    $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
    $synth.Voice = $voice
    $name = $voice.DisplayName -replace '^Microsoft ', ''
    foreach ($item in $items) {
        $stream = Wait-Operation ($synth.SynthesizeTextToStreamAsync($item.text)) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
        $reader = New-Object Windows.Storage.Streams.DataReader ($stream.GetInputStreamAt(0))
        $null = Wait-Operation ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
        $bytes = New-Object byte[] $stream.Size
        $reader.ReadBytes($bytes)
        [IO.File]::WriteAllBytes((Join-Path $Out "$name--$($item.id).wav"), $bytes)
    }
    Write-Output "$name ($($voice.Gender)): $(@($items).Count) nagrań"
}
