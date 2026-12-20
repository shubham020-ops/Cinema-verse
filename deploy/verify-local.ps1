$ErrorActionPreference = 'Continue'
Set-Location (Split-Path $PSScriptRoot -Parent) -ErrorAction Stop
$project = 'cineverse-verify-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:DATABASE_URL = 'postgresql://postgres:' + $env:POSTGRES_PASSWORD + '@postgres:5432/cineverse_verify?schema=public'
$env:REDIS_URL = 'redis://redis:6379'
$compose = @('compose', '--env-file', 'deploy/compose-input.txt', '-f', 'deploy/compose.verify.yml', '-p', $project)
$network = $project + '_default'
try {
  & docker @compose up -d --wait
  if ($LASTEXITCODE -ne 0) { throw 'Disposable services failed to start.' }
  $run = @('run', '--rm', '--network', $network, '-e', 'DATABASE_URL', '-e', 'REDIS_URL')
  & docker @run cineverse-deploy-api:local npx prisma migrate status --config prisma.deploy.config.js *> $null
  Write-Output ('Fresh database migration status exit code: ' + $LASTEXITCODE)
  & docker @run cineverse-deploy-api:local npx prisma migrate deploy --config prisma.deploy.config.js *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Migration deployment failed on the disposable database.' }
  & docker @run cineverse-deploy-api:local npx prisma migrate status --config prisma.deploy.config.js *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Migration status failed after deployment.' }
  Write-Output 'PASS: migrations applied and status checked on a fresh disposable database.'
  $source = Get-Content -Raw deploy/verify-media.mjs
  $source | & docker @run -i -e MEDIA_OUTPUT_DIR=/tmp/cineverse-output cineverse-deploy-media:local node --input-type=module -
  if ($LASTEXITCODE -ne 0) { throw 'Media verification failed.' }
} finally {
  & docker @compose down
}
