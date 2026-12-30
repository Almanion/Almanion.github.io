[CmdletBinding()]
param([string]$Destination = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$outDir = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if (-not $Destination) {
    $Destination = Join-Path (Split-Path $outDir -Parent) 'Almanion-анимация.zip'
}
$zipPath = [IO.Path]::GetFullPath($Destination)
if ([IO.Path]::GetExtension($zipPath) -ne '.zip') { throw 'Expected a ZIP destination.' }
if (-not (Test-Path -LiteralPath (Split-Path $zipPath -Parent) -PathType Container)) { throw 'Missing destination folder.' }
foreach ($scriptName in @('build.cjs', 'notes.cjs', 'example.cjs', 'sources.cjs', 'reports.cjs', 'presenter.cjs')) {
    & node (Join-Path $PSScriptRoot $scriptName) --check --offline-only
    if ($LASTEXITCODE -ne 0) { throw "The recorded evidence needs to be refreshed. See $scriptName." }
}
$audit = Get-Content -LiteralPath (Join-Path $outDir 'evidence-v2/defense-qa.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$offline = 'Almanion.html'
$htmlHash = (Get-FileHash -LiteralPath (Join-Path $outDir $offline) -Algorithm SHA256).Hash.ToLowerInvariant()
if ($htmlHash -ne $audit.htmlSha256) { throw 'Unexpected offline HTML hash.' }
$relativeFiles = @(
    $offline, 'Пульт.html', 'Запуск-и-управление.txt', 'Заметки-выступающего.pdf', 'Заметки-выступающего.html',
    'Проверенные-источники.txt', 'Числовой-пример.json', 'README.md', 'Performance.md',
    'Starfield-research.txt', 'cursor-codex-reference.png', 'manifest.json', 'evidence-v2/defense-qa.json'
)
foreach ($file in $audit.reports) {
    if ($file -notmatch '^[a-z0-9-]*verification\.json$') { throw 'Invalid evidence path.' }
    $relativeFiles += 'evidence-v2/' + $file
}
# Explicit source inventory. No local screenshots, working files or credentials.
$inventory = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'source-files.json') -Raw -Encoding UTF8 | ConvertFrom-Json
foreach ($file in $inventory) {
    if ($file -notmatch '^(animation|reference)/[A-Za-z0-9_.-]+\.(cjs|js|css|ps1|json|txt|woff2|jpg|png)$') { throw "Invalid source path $file" }
    $relativeFiles += 'source/' + $file
}
$relativeFiles += 'source/animation/source-files.json'
$seen = @{}
foreach ($rel in $relativeFiles) {
    if ($seen[$rel]) { throw "Duplicate $rel" }
    $seen[$rel] = $true
    $full = Join-Path $outDir $rel
    if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { throw "Missing $rel" }
    if ((Get-Item -LiteralPath $full).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Symlink $rel" }
}
$temporary = $zipPath + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
try {
    $stream = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew)
    $archive = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($rel in $relativeFiles) {
            $entry = $archive.CreateEntry("Almanion/$rel",[IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2026,12,30,12,0,0,[TimeSpan]::Zero)
            $sourceStream = [IO.File]::OpenRead((Join-Path $outDir $rel))
            try {
                $entryStream = $entry.Open()
                try { $sourceStream.CopyTo($entryStream) }
                finally { $entryStream.Dispose() }
            } finally { $sourceStream.Dispose() }
        }
    } finally {
        $archive.Dispose()
        $stream.Dispose()
    }
    $check = [IO.Compression.ZipFile]::OpenRead($temporary)
    try {
        if ($check.Entries.Count -ne $relativeFiles.Count) { throw 'ZIP file count mismatch.' }
        $sha = [Security.Cryptography.SHA256]::Create()
        try {
            foreach ($rel in $relativeFiles) {
                $entry = $check.GetEntry("Almanion/$rel")
                if (-not $entry) { throw "Lost archive entry $rel" }
                $inputStream = $entry.Open()
                try { $actual = [BitConverter]::ToString($sha.ComputeHash($inputStream)).Replace('-', '') }
                finally { $inputStream.Dispose() }
                $expected = (Get-FileHash -LiteralPath (Join-Path $outDir $rel) -Algorithm SHA256).Hash
                if ($actual -ne $expected) { throw "ZIP contents differ at $rel" }
            }
        } finally { $sha.Dispose() }
    } finally { $check.Dispose() }
    if (Test-Path -LiteralPath $zipPath -PathType Leaf) { [IO.File]::Replace($temporary,$zipPath,[NullString]::Value) }
    else { [IO.File]::Move($temporary,$zipPath) }
    Write-Output "Verified all $($relativeFiles.Count) files. $zipPath"
    Get-FileHash -LiteralPath $zipPath -Algorithm SHA256
} finally {
    if (Test-Path -LiteralPath $temporary -PathType Leaf) { Remove-Item -LiteralPath $temporary -Force }
}
