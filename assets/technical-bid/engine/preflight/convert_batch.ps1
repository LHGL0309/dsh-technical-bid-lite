param([Parameter(Mandatory=$true)][string]$Build)
$ErrorActionPreference = "Stop"
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  Get-ChildItem -Path $Build -Filter "_c*.docx" | Sort-Object Name | ForEach-Object {
    [string]$src = $_.FullName
    [string]$dst = [System.IO.Path]::ChangeExtension($src, ".pdf")
    if (Test-Path $dst) { Remove-Item $dst -Force }
    $doc = $word.Documents.Open($src, $false, $true)
    $pages = $doc.ComputeStatistics(2)
    $doc.SaveAs2($dst, 17)
    $doc.Close(0)
    Write-Output ("{0} PAGES={1}" -f $_.Name, $pages)
  }
} finally {
  $word.Quit()
}