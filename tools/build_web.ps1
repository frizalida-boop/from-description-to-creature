# Builds the online copy of the game into a folder (default: the web build in the scratchpad).
# The online index.html is always generated from the PC one, with lib/*.js swapped for CDN tags,
# so the PC copy can never be published as-is. Stops with an error if any lib/ script tag is left.
param([string]$Out = "C:\Users\kpiza\AppData\Local\Temp\claude\s\980180504979\scratchpad\web")
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$cdn = @{
  '<script src="lib/three.min.js"></script>'    = '<script src="https://cdn.jsdelivr.net/npm/three@0.149.0/build/three.min.js"></script>'
  '<script src="lib/GLTFLoader.js"></script>'   = '<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js"></script>'
  '<script src="lib/SkeletonUtils.js"></script>' = '<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/utils/SkeletonUtils.js"></script>'
}
New-Item -ItemType Directory -Force "$Out\js", "$Out\assets\textures" | Out-Null
Copy-Item "$root\js\*.js" "$Out\js\" -Force
Copy-Item "$root\style.css" "$Out\" -Force
Copy-Item "$root\assets\*.glb" "$Out\assets\" -Force
Copy-Item "$root\assets\textures\*" "$Out\assets\textures\" -Force
$html = [IO.File]::ReadAllText("$root\index.html")
foreach ($k in $cdn.Keys) { $html = $html.Replace($k, $cdn[$k]) }
if ($html -match '<script[^>]+src="lib/') { throw 'index.html still has a lib/ script tag; add it to the CDN list in tools/build_web.ps1' }
[IO.File]::WriteAllText("$Out\index.html", $html, (New-Object Text.UTF8Encoding $false))
"WEB_OK $Out"
