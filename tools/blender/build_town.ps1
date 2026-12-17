$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$lock = Join-Path $env:LOCALAPPDATA 'hermes\cache\scratch\blender.lock'
$blender = 'C:\Users\Student\Tools\blender-4.5.17-windows-x64\blender.exe'
$envOut = Join-Path $repo 'public\models\env'
$acquired = $false
$variants = @(@{ name = 'full'; file = 'town.glb' }, @{ name = 'lite'; file = 'town@1024.glb' })

try {
  if (Test-Path -LiteralPath $lock) {
    $pidFile = Join-Path $lock 'pid'
    $owner = if (Test-Path -LiteralPath $pidFile) { [int](Get-Content -Raw -LiteralPath $pidFile) } else { 0 }
    if ($owner -gt 0 -and (Get-Process -Id $owner -ErrorAction SilentlyContinue)) {
      throw "Blender lock is held by live PID $owner"
    }
    if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile }
    Remove-Item -LiteralPath $lock
  }
  New-Item -ItemType Directory -Path $lock | Out-Null
  [System.IO.File]::WriteAllText((Join-Path $lock 'pid'), [string]$PID)
  $acquired = $true

  foreach ($v in $variants) {
    & $blender -b -t 4 --factory-startup --python-exit-code 1 --python (Join-Path $PSScriptRoot 'env_town.py') -- --variant $v.name
    if ($LASTEXITCODE -ne 0) { throw "Blender exited with code $LASTEXITCODE" }
  }
} finally {
  if ($acquired) {
    $pidFile = Join-Path $lock 'pid'
    if (Test-Path -LiteralPath $pidFile) { Remove-Item -LiteralPath $pidFile }
    if (Test-Path -LiteralPath $lock) { Remove-Item -LiteralPath $lock }
  }
}

$npx = Join-Path $env:ProgramFiles 'nodejs\npx.cmd'
foreach ($v in $variants) {
  $raw = Join-Path $PSScriptRoot "out\town.$($v.name).raw.glb"
  $out = Join-Path $envOut $v.file
  & $npx --yes '@gltf-transform/cli@4.5.1' optimize $raw $out --compress meshopt --texture-compress webp --simplify false --prune false --palette false --flatten false --join false --instance true --instance-min 2
  if ($LASTEXITCODE -ne 0) { throw "gltf-transform exited with code $LASTEXITCODE" }
  node (Join-Path $PSScriptRoot 'inspect_town.mjs') $out
  if ($LASTEXITCODE -ne 0) { throw "$($v.file) failed inspection" }
}
