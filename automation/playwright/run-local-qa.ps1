[CmdletBinding()]
param(
    [ValidateSet('Smoke','ProductApi','ProductUi','Duplicate','Compare')][string]$Mode = 'Smoke',
    [string]$BackendPath,
    [string]$CandidatePath,
    [string]$JavaExecutable,
    [string]$FrontendPath,
    [string]$FrontendNodeExecutable,
    [switch]$Offline,
    [switch]$RunNewman,
    [ValidateSet('500','409')][string]$ExpectedDuplicateHttp = '500',
    [ValidatePattern('^[a-z0-9-]{8,24}$')][string]$FixtureKey,
    [string]$ResultDirectory
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
if (!$ResultDirectory) {
    $suffix = [Guid]::NewGuid().ToString('N').Substring(0,8)
    $ResultDirectory = Join-Path $PSScriptRoot "test-results/$($Mode.ToLowerInvariant())-$suffix"
}
$ResultDirectory = [IO.Path]::GetFullPath($ResultDirectory)
if ((Test-Path -LiteralPath $ResultDirectory) -and (Get-ChildItem -LiteralPath $ResultDirectory -Force)) {
    throw 'Select an empty result directory to preserve existing evidence.'
}
$null = New-Item -ItemType Directory -Path $ResultDirectory -Force
$node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
$playwright = Join-Path $PSScriptRoot 'node_modules/@playwright/test/cli.js'
if (!(Test-Path -LiteralPath $playwright)) {
    throw 'Install the QA lockfile with npm --prefix automation/playwright ci.'
}
$env:ZIMDUGO_QA_RESULT_DIRECTORY = $ResultDirectory

function Invoke-TestCommand([string]$Name, [string]$Executable, [string[]]$CommandArguments, [switch]$Quiet) {
    $log = Join-Path $ResultDirectory "$Name.log"
    if ($Quiet) {
        Write-Host "$Name output: $log"
        & $Executable @CommandArguments *> $log
    } else {
        & $Executable @CommandArguments 2>&1 | Tee-Object -FilePath $log
    }
    if ($LASTEXITCODE) { throw "$Name failed with exit $LASTEXITCODE. See its report and log." }
}

if ($Mode -eq 'Smoke') {
    if (!$env:ZIMDUGO_QA_BROWSER_CHANNEL -and $IsWindows) { $env:ZIMDUGO_QA_BROWSER_CHANNEL = 'msedge' }
    Invoke-TestCommand 'newman' $node @((Join-Path $PSScriptRoot 'api-contract-smoke.mjs'), '--output-dir', (Join-Path $ResultDirectory 'api'))
    Invoke-TestCommand 'browser' $node @($playwright, 'test', '--config', (Join-Path $PSScriptRoot 'provider-smoke.config.mjs'))
    return
}
if (!$BackendPath -or !$JavaExecutable) { throw 'BackendPath and JavaExecutable are required for isolated product modes.' }
$BackendPath = (Resolve-Path -LiteralPath $BackendPath).Path
$JavaExecutable = (Resolve-Path -LiteralPath $JavaExecutable).Path
if ($Mode -eq 'Compare') {
    if (!$CandidatePath) { throw 'CandidatePath must identify the separate local experiment.' }
    $CandidatePath = (Resolve-Path -LiteralPath $CandidatePath).Path
    if ($CandidatePath -eq $BackendPath) { throw 'Use separate baseline and candidate checkouts.' }
    if (!$FixtureKey) { $FixtureKey = 'qa-compare-' + [Guid]::NewGuid().ToString('N').Substring(0,8) }
    $exitCodes = [ordered]@{}
    foreach ($build in @(
        @{ Name = 'baseline'; Path = $BackendPath; Expected = '500' },
        @{ Name = 'candidate'; Path = $CandidatePath; Expected = '409' }
    )) {
        $opts = @('-NoProfile','-File',$PSCommandPath,'-Mode','Duplicate','-BackendPath',$build.Path,'-JavaExecutable',$JavaExecutable,'-FixtureKey',$FixtureKey,'-ExpectedDuplicateHttp',$build.Expected,'-ResultDirectory',(Join-Path $ResultDirectory $build.Name))
        if ($Offline) { $opts += '-Offline' }
        & (Join-Path $PSHOME 'pwsh.exe') @opts
        $exitCodes[$build.Name] = $LASTEXITCODE
    }
    $exitCodes | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $ResultDirectory 'comparison.json')
    if ($exitCodes.baseline -ne 0 -or $exitCodes.candidate -ne 0) { throw 'At least one comparison run failed. See the separate reports.' }
    return
}

$env:ZIMDUGO_QA_BACKEND_REVISION = git -C $BackendPath rev-parse HEAD
if ($LASTEXITCODE -or $env:ZIMDUGO_QA_BACKEND_REVISION -notmatch '^[0-9a-f]{40}$') { throw 'Backend revision could not be identified.' }
$env:JAVA_HOME = Split-Path -Parent (Split-Path -Parent $JavaExecutable)
$frontend = $null
if ($Mode -eq 'ProductUi') {
    if (!$FrontendPath -or !$FrontendNodeExecutable) { throw 'FrontendPath and FrontendNodeExecutable are required for ProductUi.' }
    $FrontendPath = (Resolve-Path -LiteralPath $FrontendPath).Path
    $FrontendNodeExecutable = (Resolve-Path -LiteralPath $FrontendNodeExecutable).Path
    $web = Join-Path $FrontendPath 'apps/web'
    foreach ($path in @($FrontendPath,$web)) {
        if (Get-ChildItem -LiteralPath $path -Force -File -Filter '.env*' | Where-Object Name -ne '.env.example') {
            throw 'Use a test checkout without active frontend .env files.'
        }
    }
    if ((& $FrontendNodeExecutable --version) -notmatch '^v24\.') { throw 'Use Node.js 24 for this frontend revision.' }
    $env:Path = "$(Split-Path -Parent $FrontendNodeExecutable)$([IO.Path]::PathSeparator)$env:Path"
    $pnpm = (Get-Command pnpm.cmd -CommandType Application | Select-Object -First 1).Source
    if (!(Test-Path -LiteralPath (Join-Path $FrontendPath 'node_modules'))) {
        Push-Location $FrontendPath
        try {
            $installArgs = @('install','--frozen-lockfile')
            if ($Offline) { $installArgs += '--offline' }
            Invoke-TestCommand 'frontend-install' $pnpm $installArgs -Quiet
        } finally { Pop-Location }
    }
    $env:ZIMDUGO_QA_APP_PORT = '18300'
    $env:ZIMDUGO_QA_REUSE_LOCAL_OAUTH = '1'
    $env:ZIMDUGO_QA_EXPECT_A_REPORTS = '1'
    $env:VITE_API_BASE_URL = 'http://localhost:18169'
    $env:API_BASE_URL = 'http://127.0.0.1:18169'
    $env:VITE_NAVER_MAP_CLIENT_ID = ''
    $env:VITE_GTM_CONTAINER_ID = ''
    $env:VITE_NAVER_MAP_CUSTOM_STYLE_ID_LIGHT = ''
    $env:VITE_NAVER_MAP_CUSTOM_STYLE_ID_DARK = ''
    $env:VITE_UPLOAD_HOST = ''
    $env:VITE_UPLOAD_NAMESPACE = ''
    $env:VITE_UPLOAD_BUCKET = ''
}

function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE) { throw "Docker action failed: $($args[0])" }
}
function Wait-Http([string]$Uri, [Diagnostics.Process]$Process, [int]$Seconds) {
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if ($Process.HasExited) { throw "Service exited before readiness: $Uri" }
        try {
            $response = Invoke-WebRequest -Uri $Uri -TimeoutSec 3
            if ($response.StatusCode -eq 200) { return }
        } catch {
            Start-Sleep -Milliseconds 400
        }
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Service readiness timed out: $Uri"
}
function Start-QAContainer([string]$Name, [string[]]$Arguments) {
    $id = Invoke-Docker run -d --rm --name $Name @Arguments
    $containers.Add($id)
}

$dockerEndpoint = Invoke-Docker context inspect --format '{{.Endpoints.docker.Host}}'
if ($env:DOCKER_HOST) { $dockerEndpoint = $env:DOCKER_HOST }
if ($dockerEndpoint -notmatch '^(npipe:|unix:)') { throw 'Use a local Docker engine.' }
$containers = [Collections.Generic.List[string]]::new()
$provider = $null
$backend = $null
$env:ZIMDUGO_QA_EXPECT_DUPLICATE_HTTP = $ExpectedDuplicateHttp
$env:ZIMDUGO_QA_FIXTURE_KEY = $FixtureKey
$env:ZIMDUGO_QA_BACKEND_PATCH_SHA256 = & $node -e "const cp=require('node:child_process'); const crypto=require('node:crypto'); const patch=cp.execFileSync('git',['-c','core.safecrlf=false','diff','--binary','HEAD'],{cwd:process.argv[1]}); if(patch.length) console.log(crypto.createHash('sha256').update(patch).digest('hex'));" $BackendPath
if ($LASTEXITCODE) { throw 'Backend patch fingerprint could not be calculated.' }
$env:ZIMDUGO_QA_BACKEND_LOG = Join-Path $ResultDirectory 'backend.log'
$env:ZIMDUGO_QA_OAUTH_PORT = '18269'
$env:ZIMDUGO_QA_BACKEND_PORT = '18169'
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '15469'
$env:DB_NAME = 'zimdugoqa'
$env:DB_USERNAME = 'zimdugoqa'
$env:DB_PASSWORD = [Guid]::NewGuid().ToString('N')
$env:POSTGRES_PASSWORD = $env:DB_PASSWORD
$env:REDIS_HOST = '127.0.0.1'
$env:REDIS_PORT = '16409'
$env:SPRING_ELASTICSEARCH_URIS = 'http://127.0.0.1:19319'
$env:NAVER_CLIENT_ID = 'qa-local-naver'
$env:NAVER_CLIENT_SECRET = 'qa-local-only'
$env:GEMINI_API_BASE_URL = 'http://127.0.0.1:19298'
$env:SEOUL_METRO_LOCKER_API_BASE_URL = 'http://127.0.0.1:19298'
$frontendRevision = $null
if ($Mode -eq 'ProductUi') {
    $frontendRevision = git -C $FrontendPath rev-parse HEAD
    if ($LASTEXITCODE -or $frontendRevision -notmatch '^[0-9a-f]{40}$') { throw 'Frontend revision could not be identified.' }
}
$snapshot = [ordered]@{
    mode = $Mode
    backendRevision = $env:ZIMDUGO_QA_BACKEND_REVISION
    frontendRevision = $frontendRevision
    completed = $false
    cleanup = $false
}
$settings = @(
    '--spring.profiles.active=local'
    '--server.address=127.0.0.1'
    '--server.port=18169'
    '--kakao.local.base-url=http://127.0.0.1:19298'
    '--spring.security.oauth2.client.provider.naver.authorization-uri=http://localhost:18269/authorize'
    '--spring.security.oauth2.client.provider.naver.token-uri=http://127.0.0.1:18269/token'
    '--spring.security.oauth2.client.provider.naver.user-info-uri=http://127.0.0.1:18269/userinfo'
    '--logging.level.org.hibernate.orm.jdbc.bind=off'
)
if ($Mode -eq 'ProductUi') {
    $settings += @('--auth.callback.frontend-base-url=http://localhost:18300','--auth.callback.allowed-origins[0]=http://localhost:18300')
}
try {
    $reservedPorts = @(15469,16409,19319,18269,18169)
    if ($Mode -eq 'ProductUi') { $reservedPorts += 18300 }
    foreach ($port in $reservedPorts) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        try { $listener.Start() } catch { throw "QA port already in use: $port" }
        finally { $listener.Stop() }
    }
    Start-QAContainer 'zimdugo-regression-db' @('-e', 'POSTGRES_DB=zimdugoqa', '-e', 'POSTGRES_USER=zimdugoqa', '-e', 'POSTGRES_PASSWORD', '-p', '127.0.0.1:15469:5432', 'postgis/postgis:16-3.4')
    Start-QAContainer 'zimdugo-regression-redis' @('-p', '127.0.0.1:16409:6379', 'redis:7-alpine')
    Start-QAContainer 'zimdugo-regression-search' @('-e', 'discovery.type=single-node', '-e', 'xpack.security.enabled=false', '-e', 'ES_JAVA_OPTS=-Xms384m -Xmx384m', '-p', '127.0.0.1:19319:9200', 'zimdugo-qa-elasticsearch:9.2.6')
    $provider = Start-Process -FilePath $node -ArgumentList 'local-oauth-provider.mjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $ResultDirectory 'oauth.log') -RedirectStandardError (Join-Path $ResultDirectory 'oauth-errors.log')
    Wait-Http 'http://127.0.0.1:18269/health' $provider 30
    $deadline = [DateTime]::UtcNow.AddSeconds(90)
    do {
        foreach ($container in $containers) {
            if ((Invoke-Docker inspect --format '{{.State.Running}}' $container) -ne 'true') { throw "QA container stopped: $container" }
        }
        & docker exec zimdugo-regression-db pg_isready -q -U zimdugoqa -d zimdugoqa
        $databaseReady = $LASTEXITCODE -eq 0
        & docker exec zimdugo-regression-redis redis-cli ping | Out-Null
        $redisReady = $LASTEXITCODE -eq 0
        $searchReady = $false
        try { $status = (Invoke-RestMethod 'http://127.0.0.1:19319/_cluster/health' -TimeoutSec 3).status; $searchReady = $status -in @('yellow','green') } catch {}
        if ($databaseReady -and $redisReady -and $searchReady) { break }
        Start-Sleep -Milliseconds 600
    } while ([DateTime]::UtcNow -lt $deadline)
    if (!$databaseReady -or !$redisReady -or !$searchReady) { throw 'QA dependencies did not become ready.' }

    $javaArgs = @('-classpath', 'gradle/wrapper/gradle-wrapper.jar', 'org.gradle.wrapper.GradleWrapperMain', 'bootRun', '--no-daemon', '-x', 'installGitHooks', ('"--args=' + ($settings -join ' ') + '"'))
    if ($Offline) { $javaArgs += '--offline' }
    $backend = Start-Process -FilePath $JavaExecutable -ArgumentList $javaArgs -WorkingDirectory $BackendPath -WindowStyle Hidden -PassThru -RedirectStandardOutput $env:ZIMDUGO_QA_BACKEND_LOG -RedirectStandardError (Join-Path $ResultDirectory 'backend-errors.log')
    Wait-Http 'http://127.0.0.1:18169/admin/login' $backend 180
    if ($Mode -eq 'Duplicate') {
        Invoke-TestCommand 'approval' $node @((Join-Path $PSScriptRoot 'qa002-approval.mjs'), (Join-Path $ResultDirectory 'result.json'))
    }
    if ($Mode -eq 'ProductApi' -or $RunNewman) {
        Invoke-TestCommand 'newman' $node @((Join-Path $PSScriptRoot 'api-contract-smoke.mjs'), '--product-port','18169','--output-dir',(Join-Path $ResultDirectory 'newman'))
    }
    if ($Mode -eq 'ProductUi') {
        foreach ($fixture in @('../postman/local-locker-fixtures.sql','account-switch-fixtures.sql')) {
            Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot $fixture) | & docker exec -i zimdugo-regression-db psql -v ON_ERROR_STOP=1 -U zimdugoqa -d zimdugoqa 2>&1 | Tee-Object -FilePath (Join-Path $ResultDirectory 'fixtures.log') -Append
            if ($LASTEXITCODE) { throw 'QA fixture import failed.' }
        }
        Push-Location $web
        try { Invoke-TestCommand 'frontend-build' $pnpm @('run','build') -Quiet } finally { Pop-Location }
        $env:HOST = '127.0.0.1'
        $env:PORT = '18300'
        $frontend = Start-Process -FilePath $FrontendNodeExecutable -ArgumentList '.output/server/index.mjs' -WorkingDirectory $web -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $ResultDirectory 'frontend.log') -RedirectStandardError (Join-Path $ResultDirectory 'frontend-errors.log')
        Wait-Http 'http://127.0.0.1:18300/login' $frontend 45
        Invoke-TestCommand 'browser' $node @($playwright, 'test','--config',(Join-Path $PSScriptRoot 'playwright.config.mjs'))
    }
    $snapshot.completed = $true
} finally {
    $cleanupErrors = @()
    foreach ($process in @($frontend, $backend, $provider)) {
        if ($process -and !$process.HasExited) {
            try {
                $process.Kill($true)
                if (!$process.WaitForExit(5000)) { $cleanupErrors += 'Process remained running' }
            } catch { $cleanupErrors += 'Process cleanup failed' }
        }
    }
    foreach ($id in $containers) {
        try { $null = Invoke-Docker stop $id } catch { $cleanupErrors += 'Container cleanup failed' }
    }
    $snapshot.cleanup = $cleanupErrors.Count -eq 0
    $snapshot | ConvertTo-Json | Set-Content -Encoding utf8 -LiteralPath (Join-Path $ResultDirectory 'run-summary.json')
    if ($cleanupErrors.Count) { throw ($cleanupErrors -join ', ') }
}
