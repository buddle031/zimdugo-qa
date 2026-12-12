$ErrorActionPreference = 'Stop'
$apiRoot = 'http://127.0.0.1:18149'
$seed = (Get-Content -Raw -LiteralPath $args[0] | ConvertFrom-Json).'Admin fixtures'.Publish
if (!$seed -or $seed.reportId -lt 1) { throw 'Expected a synthetic report from cycle2-api' }
$keyword = "QACyclePublish$($seed.reportId)"
$rawAddress = $seed.roadAddress
$publicGet = @{
    Search = "/api/v1/lockers/search?lat=37.58&lng=126.997&keyword=$keyword"
    Suggest = "/api/v1/lockers/suggest?lat=37.58&lng=126.997&keyword=$keyword"
    Pins = '/api/v1/lockers/pins?swLat=37.5795&swLng=126.9965&neLat=37.5805&neLng=126.9975&zoom=17'
}

function Invoke-FixtureSql([string]$sql) {
    $value = $sql | docker exec -i zimdugo-qa-db psql -v ON_ERROR_STOP=1 -U zimdugoqa -d zimdugoqa -Atq
    if ($LASTEXITCODE) { throw 'Isolated fixture query failed' }
    $value
}

$database = Invoke-FixtureSql 'select current_database();'
if ($database -ne 'zimdugoqa') { throw 'Expected isolated QA database' }
$reportId = [int]$seed.reportId
if ($reportId -notmatch '^\d+$') { throw 'Expected the submitted report from the account-switch test' }
$password = [Guid]::NewGuid().ToString('N')
Invoke-FixtureSql @"
CREATE EXTENSION IF NOT EXISTS pgcrypto;
INSERT INTO admin_members (username,password,name,role,created_at)
VALUES ('qa-cycle2-publication',crypt('$password',gen_salt('bf',10)),'QA Local Admin','ROLE_ADMIN',now())
ON CONFLICT (username) DO UPDATE SET password=EXCLUDED.password;
"@

function Read-Csrf([string]$body) {
    $match = [regex]::Match($body,'<input\b(?=[^>]*\bname="_csrf")(?=[^>]*\bvalue="([^"]+)")[^>]*>')
    if (!$match.Success) { throw 'CSRF control missing on local form' }
    [System.Net.WebUtility]::HtmlDecode($match.Groups[1].Value)
}

function Read-State {
    $line = Invoke-FixtureSql "select r.status || '|' || coalesce(r.applied_locker_id::text,'') || '|' || coalesce(l.publication_status,'') from locker_reports r left join lockers l on r.applied_locker_id=l.id where r.id=$reportId;"
    if (!$line) { throw 'Test report not found' }
    $status,$id,$visibility = $line.Split('|')
    [pscustomobject]@{Report=$status;LockerId=$id;Locker=$visibility}
}

function Read-Public([string]$path) {
    Invoke-WebRequest -Uri "$apiRoot$path" -Headers @{'Accept-Language'='ko'} -SkipHttpErrorCheck -TimeoutSec 8
}

function Get-Items($response) {
    if ([int]$response.StatusCode -ne 200) { throw "Unexpected HTTP $($response.StatusCode) in public observation" }
    ($response.Content | ConvertFrom-Json).data.items
}

function Assert-NonPublic([string]$expectState) {
    $baselineIds = $script:existingPinIds
    $stage = Read-State
    if ($stage.Report -ne $expectState) { throw "Expected $expectState but got $($stage.Report)" }
    $counts = [ordered]@{}
    foreach ($channel in 'Search','Pins','Suggest') {
        $response = Read-Public $publicGet[$channel]
        $items = @(Get-Items $response)
        if ($channel -eq 'Pins') { $items = @($items | Where-Object { $_.lockerId -notin $baselineIds }) }
        $counts[$channel] = $items.Count
        if ($counts[$channel] -ne 0) { throw "$expectState unexpectedly appeared on $channel" }
    }
    $detailStatus = $null
    if ($stage.LockerId) {
        $detailStatus = [int](Read-Public "/api/v1/lockers/$($stage.LockerId)?lat=37.58&lng=126.997").StatusCode
        if ($stage.Locker -ne 'DRAFT' -or $detailStatus -ne 404) { throw 'Draft detail or publication state differs from expected' }
    }
    [pscustomobject]@{State=$stage;ItemCounts=$counts;DetailHttp=$detailStatus}
}

$loginPage = Invoke-WebRequest "$apiRoot/admin/login" -SessionVariable qaAdmin -TimeoutSec 10
$login = Invoke-WebRequest "$apiRoot/admin/login" -Method Post -Body @{username='qa-cycle2-publication';password=$password;_csrf=(Read-Csrf $loginPage.Content)} -WebSession $qaAdmin -TimeoutSec 10
if ($login.BaseResponse.RequestMessage.RequestUri.AbsolutePath -ne '/admin') { throw 'Local administrator login failed' }
$reviewUrl = "$apiRoot/admin/locker-reports/$reportId"
$reviewPage = Invoke-WebRequest $reviewUrl -WebSession $qaAdmin -TimeoutSec 12
$script:existingPinIds = @(Get-Items (Read-Public $publicGet.Pins) | ForEach-Object { $_.lockerId })
$submitted = Assert-NonPublic 'SUBMITTED'

$firstBody = @{_csrf=(Read-Csrf $reviewPage.Content);placeName=$keyword + "Place";lockerName=$keyword;roadAddress=$rawAddress;latitude='37.58';longitude='126.997'}
$null = Invoke-WebRequest "$reviewUrl/approve" -Method Post -Body $firstBody -WebSession $qaAdmin -TimeoutSec 12
$draft = Assert-NonPublic 'TRANSLATION_REQUIRED'
$lockerId = [int]$draft.State.LockerId

$translationPage = Invoke-WebRequest "$reviewUrl/translations" -WebSession $qaAdmin -TimeoutSec 12
$translationBody = @{_csrf=(Read-Csrf $translationPage.Content)}
$languages = @('ENGLISH','JAPANESE','SIMPLIFIED_CHINESE','TRADITIONAL_CHINESE')
for ($i=0; $i -lt $languages.Count; $i++) {
    $language = $languages[$i]
    $translationBody["placeTranslations[$i].language"]=$language
    $translationBody["placeTranslations[$i].name"]="$keyword Place $language"
    $translationBody["placeTranslations[$i].roadAddress"]=$rawAddress
    $translationBody["lockerTranslations[$i].language"]=$language
    $translationBody["lockerTranslations[$i].name"]="$keyword $language"
    $translationBody["lockerTranslations[$i].roadAddress"]=$rawAddress
}
$null = Invoke-WebRequest "$reviewUrl/translations/all" -Method Post -Body $translationBody -WebSession $qaAdmin -TimeoutSec 12
$pending = Assert-NonPublic 'READY_FOR_APPROVAL'
if ([int]$pending.State.LockerId -ne $lockerId) { throw 'Locker ID changed between stages' }

$reviewPage = Invoke-WebRequest $reviewUrl -WebSession $qaAdmin -TimeoutSec 12
$timer = [Diagnostics.Stopwatch]::StartNew()
$null = Invoke-WebRequest "$reviewUrl/approve-translations" -Method Post -Body @{_csrf=(Read-Csrf $reviewPage.Content)} -WebSession $qaAdmin -TimeoutSec 12
$firstSeen = [ordered]@{}
$watchPaths = [ordered]@{ Search=$publicGet.Search; Pins=$publicGet.Pins; Suggest=$publicGet.Suggest; Detail="/api/v1/lockers/${lockerId}?lat=37.58&lng=126.997" }
for ($sample=0; $sample -lt 12 -and $firstSeen.Count -lt $watchPaths.Count; $sample++) {
    foreach ($channel in $watchPaths.Keys) {
        if ($firstSeen.Contains($channel)) { continue }
        $response = Read-Public $watchPaths[$channel]
        $ids = if ($channel -eq 'Detail') {
            if ([int]$response.StatusCode -eq 200) {($response.Content | ConvertFrom-Json).data.lockerId}
        } else {
            Get-Items $response | ForEach-Object { $_.lockerId }
        }
        if (@($ids) -contains $lockerId) {
            $firstSeen[$channel] = [ordered]@{LockerId=$lockerId;Http=[int]$response.StatusCode;ObservedMs=$timer.ElapsedMilliseconds}
        }
    }
    if ($firstSeen.Count -lt $watchPaths.Count) { Start-Sleep -Milliseconds 400 }
}
$approved = Read-State
if ($approved.Report -ne 'APPROVED' -or $approved.Locker -ne 'ACTIVE' -or $firstSeen.Count -ne $watchPaths.Count) { throw 'Post-approval channels did not match' }
[pscustomobject]@{ReportId=[int]$reportId;Before=@($submitted,$draft,$pending);Approved=$approved;FirstObserved=$firstSeen} |
    ConvertTo-Json -Depth 10
