# 新しいお知らせを、ひな形（hinagata-news.html）から作って、ホームページ・ビルダーで開く。
# サイトのフォルダの「_お知らせを書く.bat」から動く。名前は今日の日付の news-年月日.html
# （同じ日の2本目からは news-年月日b.html、c…）にし、日付の欄にも今日の日付を入れておく。
# Windows PowerShell 5.1 が日本語を読めるように、このファイルは BOM 付きの UTF-8 で保存する。

$ErrorActionPreference = 'Stop'
$site = Split-Path -Parent $PSScriptRoot
$template = Join-Path $site 'hinagata-news.html'
if (-not (Test-Path -LiteralPath $template)) {
    Write-Host 'ひな形 hinagata-news.html が見つかりません。GitHub Desktop で Pull origin を押してから、もう一度ためしてください。'
    exit 1
}

$today = Get-Date
$base = 'news-' + $today.ToString('yyyyMMdd')
$name = $null
foreach ($tail in @('') + [string[]][char[]]'bcdefghijklmnopqrstuvwxyz') {
    if (-not (Test-Path -LiteralPath (Join-Path $site "$base$tail.html"))) { $name = "$base$tail.html"; break }
}
if (-not $name) {
    Write-Host '今日のお知らせが多すぎて、名前を付けられません。'
    exit 1
}
$path = Join-Path $site $name

$utf8 = New-Object System.Text.UTF8Encoding($false)
$text = [System.IO.File]::ReadAllText($template, $utf8)
if ($text.IndexOf('ここに題名を書きます') -lt 0) {
    Write-Host 'ひな形が書き換えられているようです。GitHub Desktop で Pull origin を押すと元に戻ります。作ったファイルの中身を確かめてください。'
}
$text = $text.Replace('<p class="news__date">年.月.日', '<p class="news__date">' + $today.ToString('yyyy.MM.dd'))
[System.IO.File]::WriteAllText($path, $text, $utf8)
Write-Host "$name を作りました。題名と本文を書き換えて、上書き保存してください。"
if ($env:SHIBA_NO_OPEN -eq '1') { exit 0 }   # 試すときだけ使う（作るだけで開かない）

$hpb = $null
foreach ($key in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\App Paths\HPBPAGE.EXE',
                   'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\HPBPAGE.EXE')) {
    try { $hpb = (Get-ItemProperty -LiteralPath $key -ErrorAction Stop).'(default)' } catch { $hpb = $null }
    if ($hpb -and (Test-Path -LiteralPath $hpb)) { break }
    $hpb = $null
}
if ($hpb) {
    Start-Process -FilePath $hpb -ArgumentList ('"' + $path + '"')
} else {
    Write-Host 'ホームページ・ビルダーが見つからないので、フォルダを開きます。作ったファイルを右クリックして、ホームページ・ビルダーで開いてください。'
    Start-Process -FilePath 'explorer.exe' -ArgumentList ('/select,"' + $path + '"')
}
Start-Sleep -Seconds 3
