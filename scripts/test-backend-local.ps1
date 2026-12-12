param(
  [string]$PostgresBin = 'C:\Program Files\PostgreSQL\18\bin',
  [switch]$HttpSmoke,
  [switch]$GoogleLive,
  [switch]$SearchPerformance,
  [switch]$DetailPerformance
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$runnerTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$root = Join-Path $runnerTemp ('yudisium-test-' + [guid]::NewGuid().ToString('N'))
if ((Split-Path -Parent $root) -ne $runnerTemp.TrimEnd([IO.Path]::DirectorySeparatorChar)) {
  throw 'Unexpected PostgreSQL test directory'
}
$data = Join-Path $root 'data'
$log = Join-Path $root 'postgres.log'
$pgCtl = Join-Path $PostgresBin 'pg_ctl.exe'
$previousPassword = $env:PGPASSWORD
$previousUrl = $env:YUDISIUM_TEST_DATABASE_URL
$started = $false
$exitCode = 1

function Check-Native([string]$Operation) {
  if ($LASTEXITCODE -ne 0) { throw "$Operation failed ($LASTEXITCODE)" }
}

Push-Location $repo
try {
  if ($GoogleLive -and $HttpSmoke) { throw 'Run live Google and HTTP smoke as separate modes' }
  if ($GoogleLive) {
    & node --import tsx scripts/test-google-live-local.ts --check
    Check-Native 'check local OAuth configuration'
  }
  New-Item -ItemType Directory -Path $root | Out-Null
  $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
  $listener.Start()
  $port = $listener.LocalEndpoint.Port
  $listener.Stop()

  $pass = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
  $passwordFile = Join-Path $root 'pw'
  [IO.File]::WriteAllText($passwordFile, $pass, [Text.UTF8Encoding]::new($false))
  & (Join-Path $PostgresBin 'initdb.exe') -D $data -U yudisium_test --encoding=UTF8 --locale=C -A scram-sha-256 --pwfile=$passwordFile
  Check-Native 'initdb'
  Remove-Item -LiteralPath $passwordFile
  & $pgCtl -D $data -l $log -o "-h 127.0.0.1 -p $port" -w -t 25 start
  Check-Native 'start local PostgreSQL'
  $started = $true
  $env:PGPASSWORD = $pass
  & (Join-Path $PostgresBin 'createdb.exe') -h 127.0.0.1 -p $port -U yudisium_test yudisium_test
  Check-Native 'create temporary test database'
  $env:YUDISIUM_TEST_DATABASE_URL = 'postgresql://yudisium_test:{0}@127.0.0.1:{1}/yudisium_test' -f $pass, $port

  if ($GoogleLive) {
    & node --import tsx scripts/test-google-live-local.ts
    Check-Native 'run live Google test server'
  } elseif ($SearchPerformance) {
    & node --import tsx scripts/benchmark-admin-search.ts
    Check-Native 'benchmark admin search'
  } elseif ($DetailPerformance) {
    & node --import tsx scripts/benchmark-account-detail.mjs
    Check-Native 'benchmark account detail'
  } else {
    & npm.cmd run test:backend
    Check-Native 'run backend test suite'
    if ($HttpSmoke) {
      & node --import tsx scripts/test-backend-http.mjs
      Check-Native 'run HTTP smoke test'
    }
  }
  $exitCode = 0
} finally {
  if ($started) {
    & $pgCtl -D $data -w -t 25 stop -m fast
    if ($LASTEXITCODE -ne 0) { $exitCode = 1 }
  }
  $env:PGPASSWORD = $previousPassword
  $env:YUDISIUM_TEST_DATABASE_URL = $previousUrl
  if ((Test-Path -LiteralPath $root) -and -not (Test-Path -LiteralPath (Join-Path $data 'postmaster.pid'))) {
    $resolved = (Resolve-Path -LiteralPath $root).Path
    if ($resolved -eq $root -and (Split-Path -Leaf $resolved) -like 'yudisium-test-*') {
      Remove-Item -LiteralPath $resolved -Recurse -Force
    }
  }
  Pop-Location
}
exit $exitCode
