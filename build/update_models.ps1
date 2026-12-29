# Обновляет встроенные копии файлов (assets\embedded\*.js) для запуска игры двойным щелчком.
# Запускается из update_models.bat. Node.js не нужен.
$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root 'assets'
$emb = Join-Path $assets 'embedded'
if (Test-Path $emb) { Remove-Item $emb -Recurse -Force }
New-Item -ItemType Directory -Path $emb | Out-Null
$n = 0
Get-ChildItem -Path $assets -Recurse -File | Where-Object { $_.FullName -notlike "$emb*" -and $_.Extension -match '^\.(glb|jpg|jpeg|png)$' } | ForEach-Object {
  $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
  $key = [regex]::Replace($rel, '[^a-zA-Z0-9]', '_')
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($_.FullName))
  $txt = 'window.EMBEDDED_ASSETS=window.EMBEDDED_ASSETS||{};window.EMBEDDED_ASSETS["' + $rel + '"]="' + $b64 + '";'
  [IO.File]::WriteAllText((Join-Path $emb ($key + '.js')), $txt, (New-Object System.Text.UTF8Encoding($false)))
  $n++
}
Write-Host "Готово. Обновлено файлов: $n. Обновите страницу игры (F5)."
