$ErrorActionPreference = "Stop"

$SharedJwtSecret = if ($env:JWT_SECRET) { $env:JWT_SECRET } else { "firstgear-unified-dev-jwt-secret-min-32-chars-2026" }
$DbUrl = if ($env:DATABASE_URL) { $env:DATABASE_URL } else { "postgresql://firstgear:firstgear_dev_pass@localhost:5433/firstgear_db" }
$UsePg = if ($env:USE_POSTGRES) { $env:USE_POSTGRES } else { "true" }
$RedisUrl = if ($env:REDIS_URL) { $env:REDIS_URL } else { "redis://localhost:6379" }

$env:JWT_SECRET = $SharedJwtSecret
$env:JWT_ISSUER = "firstgear-auth"
$env:JWT_AUDIENCE = "firstgear-api"
$env:DATABASE_URL = $DbUrl
$env:USE_POSTGRES = $UsePg
$env:REDIS_URL = $RedisUrl
$env:SEED_ADMIN_EMAIL = "admin@firstgear.in"
$env:SEED_ADMIN_PHONE = "+919800000001"
$env:SEED_ADMIN_NAME = "FirstGear Admin"
$env:SEED_ADMIN_PASSWORD = "Admin@FirstGear2026!"
$env:CORS_ORIGIN = "http://localhost:5173"
$env:EVENT_BUS_ENABLED = "true"
$env:EVENT_CONSUMER_ENABLED = "true"
$env:REDIS_ENABLED = "true"
$env:ALLOW_DEV_AUTH = "false"
$env:SCHEDULING_SERVICE_URL = "http://localhost:4003"
$env:AUTH_SERVICE_URL = "http://localhost:3000"
$env:ONBOARDING_SERVICE_URL = "http://localhost:3002"
$env:BILLING_SERVICE_URL = "http://localhost:3004"
$env:FLEET_SERVICE_URL = "http://localhost:4005"
$env:AUDIT_SERVICE_URL = "http://localhost:4006"
$env:NOTIFICATION_SERVICE_URL = "http://localhost:4007"

$services = @(
  @{ Name = "auth"; Dir = "D:\FirstGear\backend\services\firstgear-auth-rbac"; Port = "3000"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "onboarding"; Dir = "D:\FirstGear\backend\services\onboarding"; Port = "3002"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "scheduling"; Dir = "D:\FirstGear\backend\services\scheduling"; Port = "4003"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "billing"; Dir = "D:\FirstGear\backend\services\billing"; Port = "3004"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "fleet-rto"; Dir = "D:\FirstGear\backend\services\fleet-rto"; Port = "4005"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "audit"; Dir = "D:\FirstGear\backend\services\audit"; Port = "4006"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "notifications"; Dir = "D:\FirstGear\backend\services\notifications"; Port = "4007"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "api-gateway"; Dir = "D:\FirstGear\backend\api-gateway"; Port = "8080"; Cmd = "node"; Args = @("src/server.js") },
  @{ Name = "frontend"; Dir = "D:\FirstGear\frontend"; Port = "5173"; Cmd = "npx.cmd"; Args = @("vite", "--host", "--port", "5173") }
)

$procs = @()
foreach ($svc in $services) {
  $env:PORT = $svc.Port
  Write-Host "Starting $($svc.Name) on :$($svc.Port)..."
  $p = Start-Process -FilePath $svc.Cmd -ArgumentList $svc.Args -WorkingDirectory $svc.Dir -PassThru -NoNewWindow
  $procs += $p
}

Write-Host ""
Write-Host "All 9 FirstGear servers launched! Press Ctrl+C to stop."
Write-Host "  Frontend:    http://localhost:5173"
Write-Host "  API Gateway: http://localhost:8080/health"
Write-Host "  Admin Login: admin@firstgear.in / Admin@FirstGear2026!"

try {
  Wait-Process -Id ($procs | ForEach-Object { $_.Id })
} finally {
  foreach ($p in $procs) {
    if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
  }
}
