[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$BackendPath,
    [Parameter(Mandatory)][string]$JavaExecutable,
    [switch]$Offline,
    [switch]$RunNewman,
    [ValidateSet('500','409')][string]$ExpectedDuplicateHttp = '500',
    [ValidatePattern('^[a-z0-9-]{8,24}$')][string]$FixtureKey,
    [string]$ResultDirectory = (Join-Path $PSScriptRoot 'test-results/qa002-live')
)
$ErrorActionPreference = 'Stop'
& (Join-Path $PSScriptRoot 'run-local-qa.ps1') -Mode Duplicate @PSBoundParameters
