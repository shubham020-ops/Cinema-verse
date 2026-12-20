$ErrorActionPreference = 'Continue'
Set-Location (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent) -ErrorAction Stop
$id = [guid]::NewGuid().ToString('N').Substring(0, 12)
$project = 'cineverse-load-' + $id
$api = $project + '-api'
$generator = $project + '-generator'
$network = $project + '_default'
$bench = (Resolve-Path deploy/load).Path
$output = Join-Path $bench ('results-' + $id + '.json')
$resourceOutput = Join-Path $bench ('results-' + $id + '.resources.jsonl')
$env:POSTGRES_PASSWORD = [guid]::NewGuid().ToString('N')
$env:DATABASE_URL = 'postgresql://postgres:' + $env:POSTGRES_PASSWORD + '@postgres:5432/cineverse_verify?schema=public'
$env:REDIS_URL = 'redis://redis:6379'
$compose = @('compose', '--env-file', 'deploy/compose-input.txt', '-f', 'deploy/compose.verify.yml', '-p', $project)
$run = @('run', '--rm', '--network', $network, '-e', 'DATABASE_URL', '-e', 'REDIS_URL')
$mount = 'type=bind,source=' + $bench + ',target=/bench,readonly'
$started = $false
$sampler = $null
try {
  & docker @compose up -d --wait
  if ($LASTEXITCODE -ne 0) { throw 'Disposable services failed to start.' }
  & docker @run cineverse-deploy-api:local npx prisma migrate deploy --config prisma.deploy.config.js *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Disposable migrations failed.' }
  & docker @run --mount $mount cineverse-deploy-api:local node /bench/seed.mjs
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic seed failed.' }
  & docker run --rm -d --name $api --network $network --cpus 2 --memory 1g -p '127.0.0.1::3000' -e DATABASE_URL -e REDIS_URL --mount $mount cineverse-deploy-api:local node /bench/server.mjs *> $null
  if ($LASTEXITCODE -ne 0) { throw 'Benchmark server failed to start.' }
  $started = $true
  $binding = (& docker port $api 3000/tcp | Select-Object -First 1).Trim()
  $base = 'http://' + $binding
  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    try { $null = Invoke-WebRequest -UseBasicParsing -Uri ($base + '/bench/metrics') -TimeoutSec 2 -ErrorAction Stop; $ready = $true; break }
    catch { Start-Sleep -Seconds 1 }
  }
  if (-not $ready) { throw 'Benchmark server did not become ready.' }
  $postgres = (& docker @compose ps -q postgres).Trim()
  $redis = (& docker @compose ps -q redis).Trim()
  $sampler = Start-Job -ScriptBlock {
    param($api, $postgres, $redis, $generator, $file)
    while ($true) {
      $rows = & docker stats --no-stream --format '{{json .}}' $api $postgres $redis $generator 2>$null
      foreach ($row in $rows) {
        try {
          $stats = $row | ConvertFrom-Json
          ([pscustomobject]@{ time = [DateTime]::UtcNow.ToString('o'); stats = $stats } | ConvertTo-Json -Compress -Depth 5) | Add-Content -Path $file -Encoding UTF8
        } catch { }
      }
      Start-Sleep -Seconds 2
    }
  } -ArgumentList $api, $postgres, $redis, $generator, $resourceOutput
  $lines = & docker run --rm --name $generator --network $network --cpus 2 --memory 1g -e BENCH_INTERNAL=1 --mount $mount cineverse-deploy-api:local node /bench/client.mjs ('http://' + $api + ':3000') $api $postgres $redis '-'
  if ($LASTEXITCODE -ne 0) { throw 'Load generator failed.' }
  $report = $lines | Where-Object { $_.StartsWith('RESULT_JSON:') } | Select-Object -Last 1
  if (-not $report) { throw 'Load generator returned no report.' }
  $report.Substring(12) | Set-Content -Path $output -Encoding UTF8
  $lines | Where-Object { -not $_.StartsWith('RESULT_JSON:') } | Write-Output
  Write-Output ('Results saved to ' + $output)
  Write-Output ('Resource samples saved to ' + $resourceOutput)
} finally {
  if ($sampler) { Stop-Job $sampler; Remove-Job $sampler }
  if ($started) { & docker stop $api *> $null }
  & docker @compose down
}
