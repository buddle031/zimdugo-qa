$ErrorActionPreference = 'Stop'
$apiRoot = 'http://127.0.0.1:18149'
$keyword = 'QACycle2'
$rawAddress = 'QA Switch Report A'
$publicGet = @{
    Search = "/api/v1/lockers/search?lat=37.56&lng=126.98&keyword=$keyword"
    Suggest = "/api/v1/lockers/suggest?lat=37.56&lng=126.98&keyword=$keyword"
    Pins = '/api/v1/lockers/pins?swLat=37.5595&swLng=126.9795&neLat=37.5605&neLng=126.9805&zoom=17'
}

function Invoke-FixtureSql([string]$sql) {
    $value = $sql | docker exec -i zimdugo-qa-db psql -v ON_ERROR_STOP=1 -U zimdugoqa -d zimdugoqa -Atq
    if ($LASTEXITCODE) { throw 'Isolated fixture query failed' }
    $value
}

$database = Invoke-FixtureSql 'select current_database();'
if ($database -ne 'zimdugoqa') { throw 'Expected isolated QA database' }
$password = [Guid]::NewGuid().ToString('N')
Invoke-FixtureSql @"
CREATE EXTENSION IF NOT EXISTS pgcrypto;
INSERT INTO admin_members (username,password,name,role,created_at)
VALUES ('qa-cycle2-auto',crypt('$password',gen_salt('bf',10)),'QA Local Admin','ROLE_ADMIN',now())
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
    $stage = Read-State
    if ($stage.Report -ne $expectState) { throw "Expected $expectState but got $($stage.Report)" }
    $counts = [ordered]@{}
    foreach ($channel in 'Search','Pins','Suggest') {
        $response = Read-Public $publicGet[$channel]
        $counts[$channel] = @(Get-Items $response).Count
        if ($counts[$channel] -ne 0) { throw "$expectState unexpectedly appeared on $channel" }
    }
    $detailStatus = $null
    if ($stage.LockerId) {
        $detailStatus = [int](Read-Public "/api/v1/lockers/$($stage.LockerId)?lat=37.56&lng=126.98").StatusCode
        if ($stage.Locker -ne 'DRAFT' -or $detailStatus -ne 404) { throw 'Draft detail or publication state differs from expected' }
    }
    [pscustomobject]@{State=$stage;ItemCounts=$counts;DetailHttp=$detailStatus}
}

$loginPage = Invoke-WebRequest "$apiRoot/admin/login" -SessionVariable qaAdmin -TimeoutSec 10
$login = Invoke-WebRequest "$apiRoot/admin/login" -Method Post -Body @{username='qa-cycle2-auto';password=$password;_csrf=(Read-Csrf $loginPage.Content)} -WebSession $qaAdmin -TimeoutSec 10
if ($login.BaseResponse.RequestMessage.RequestUri.AbsolutePath -ne '/admin') { throw 'Local administrator login failed' }
$seed = (Get-Content -Raw -LiteralPath $args[0] | ConvertFrom-Json).'Admin fixtures'
if (!$seed) { throw 'Missing API-generated synthetic fixtures' }
$missing = [int]$seed.MissingTranslation.reportId
$rejected = [int]$seed.Reject.reportId
$issue = [int]$seed.Issue.reportId
if ($missing -lt 1 -or $rejected -lt 1 -or $issue -lt 1) { throw 'Invalid synthetic fixture IDs' }

function Open-Review([string]$path) {
    Invoke-WebRequest "$apiRoot$path" -WebSession $qaAdmin -TimeoutSec 10
}
function Submit-Review([string]$path,[string]$action,[hashtable]$fields) {
    $fields._csrf = Read-Csrf (Open-Review $path).Content
    Invoke-WebRequest "$apiRoot$path/$action" -Method Post -Body $fields -WebSession $qaAdmin -TimeoutSec 10
}
$outcomes = [ordered]@{}
$idPath = "/admin/locker-issue-reports/$issue"
if (!(Open-Review '/admin/locker-issue-reports').Content.Contains($idPath)) { throw 'Expected issue in admin list' }
$issueBefore = Invoke-FixtureSql "select locker_id || '|' || report_status from locker_issue_reports where id=$issue;"
$processed = Submit-Review $idPath 'resolve' @{reviewMemo='QA Cycle 2 resolved'}
$issueAfter = Invoke-FixtureSql "select locker_id || '|' || report_status from locker_issue_reports where id=$issue;"
if ($issueBefore -ne '1|PENDING' -or $issueAfter -ne '1|RESOLVED' -or !$processed.Content.Contains('QA Cycle 2 resolved')) { throw 'Issue state did not match' }
$outcomes['TC-31'] = @{id=$issue;before=$issueBefore;after=$issueAfter;adminList=$true}

$reportId = $missing
$keyword = "QACycleMissing$missing"
$reviewPath = "/admin/locker-reports/$missing"
$null = Submit-Review $reviewPath 'approve' @{placeName="QA Missing Place $missing";lockerName=$keyword;roadAddress=$seed.MissingTranslation.roadAddress;latitude='37.56';longitude='126.98'}
$state = Read-State
if ($state.Report -ne 'TRANSLATION_REQUIRED' -or $state.Locker -ne 'DRAFT') { throw 'Expected draft awaiting translation' }
$translationPage = Open-Review "$reviewPath/translations"
$translationBody = @{_csrf=(Read-Csrf $translationPage.Content)}
$languages = @('ENGLISH','JAPANESE','SIMPLIFIED_CHINESE','TRADITIONAL_CHINESE')
for ($i=0; $i -lt $languages.Count; $i++) {
    foreach ($type in 'place','locker') {
        $translationBody["$($type)Translations[$i].language"] = $languages[$i]
        $translationBody["$($type)Translations[$i].name"] = if ($i -eq 3) { "" } else { "$keyword $($languages[$i])" }
        $translationBody["$($type)Translations[$i].roadAddress"] = $seed.MissingTranslation.roadAddress
    }
}
$validationResponse = Invoke-WebRequest "$apiRoot$reviewPath/translations/all" -Method Post -Body $translationBody -WebSession $qaAdmin -TimeoutSec 12
$review = Open-Review $reviewPath
$buttonOffered = $review.Content.Contains("$reviewPath/approve-translations")
if ($buttonOffered -or (Read-State).Report -ne 'TRANSLATION_REQUIRED') { throw 'Missing translation incorrectly enabled final approval' }
$publicGet.Search = "/api/v1/lockers/search?lat=37.56&lng=126.98&keyword=$keyword"
$publicGet.Suggest = "/api/v1/lockers/suggest?lat=37.56&lng=126.98&keyword=$keyword"
$searchCount = @(Get-Items (Read-Public $publicGet.Search)).Count
$suggestCount = @(Get-Items (Read-Public $publicGet.Suggest)).Count
$pinCount = @(Get-Items (Read-Public $publicGet.Pins) | Where-Object { $_.lockerId -eq [int]$state.LockerId }).Count
$detailHttp = [int](Read-Public "/api/v1/lockers/$($state.LockerId)?lat=37.56&lng=126.98").StatusCode
if ($searchCount -or $suggestCount -or $pinCount -or $detailHttp -ne 404) { throw 'Draft appeared in public responses' }
$outcomes['TC-39'] = @{id=$missing;state=$state;finalApprovalOffered=$buttonOffered;saveHttp=[int]$validationResponse.StatusCode;missing='TRADITIONAL_CHINESE';search=$searchCount;suggest=$suggestCount;pins=$pinCount;detail=$detailHttp}

$reportId = $rejected
$reviewPath = "/admin/locker-reports/$rejected"
if ((Read-State).Report -ne 'SUBMITTED') { throw 'Expected synthetic unreviewed report' }
$reject = Submit-Review $reviewPath 'reject' @{rejectionMemo='QA Cycle 2 synthetic rejection'}
$state = Read-State
if ($state.Report -ne 'REJECTED' -or $state.LockerId -or !$reject.Content.Contains('QA Cycle 2 synthetic rejection')) { throw 'Rejected report or memo did not match' }
$outcomes['TC-40'] = @{id=$rejected;state=$state;memoVisible=$true}
$outcomes | ConvertTo-Json -Depth 8
