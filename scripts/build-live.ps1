$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  Push-Location frontend
  try {
    npm install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
    $env:VITE_JIRA_LIVE = "true"
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "Frontend build failed" }
  } finally {
    Remove-Item Env:VITE_JIRA_LIVE -ErrorAction SilentlyContinue
    Pop-Location
  }
  $staticPath = Join-Path $root "backend/src/main/resources/static"
  if (Test-Path $staticPath) { Remove-Item -Recurse -Force $staticPath }
  New-Item -ItemType Directory -Force $staticPath | Out-Null
  Copy-Item -Path "frontend/dist/*" -Destination $staticPath -Recurse -Force
  Push-Location backend
  try {
    mvn -B clean package
    if ($LASTEXITCODE -ne 0) { throw "Backend build failed" }
  } finally { Pop-Location }
  Write-Host "Live application JAR is ready in backend/target. Configure Jira at runtime."
} finally { Pop-Location }
