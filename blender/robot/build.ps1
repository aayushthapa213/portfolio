$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$blender = 'C:\Users\Student\Tools\blender-4.5.17-windows-x64\blender.exe'
$asset = Join-Path $repo 'public\models\aayush-jr.glb'
$optimized = Join-Path $repo 'public\models\aayush-jr.optimized.glb'
$code = 0

if (-not (Test-Path -LiteralPath $blender)) {
    throw "Blender 4.5 was not found at $blender"
}

Push-Location $repo
try {
    & $blender --background --python (Join-Path $PSScriptRoot 'build_robot.py')
    if ($LASTEXITCODE -ne 0) {
        $code = $LASTEXITCODE
    }

    if ($code -eq 0) {
        if (Test-Path -LiteralPath $optimized) {
            Remove-Item -LiteralPath $optimized -Force
        }
        & npm.cmd exec --yes --package=@gltf-transform/cli@4.5.1 -- gltf-transform optimize `
            $asset $optimized --compress meshopt --texture-compress webp `
            --flatten false --join false --instance false --palette false --simplify false
        if ($LASTEXITCODE -ne 0) {
            $code = $LASTEXITCODE
        } elseif ((Get-Item -LiteralPath $optimized).Length -gt 900000) {
            throw 'Optimized robot GLB exceeds the 900 KB hard limit.'
        } else {
            Move-Item -LiteralPath $optimized -Destination $asset -Force
        }
    }
} finally {
    Pop-Location
}

if ($code -ne 0) {
    exit $code
}

Write-Output ("Final GLB: {0} bytes" -f (Get-Item -LiteralPath $asset).Length)
