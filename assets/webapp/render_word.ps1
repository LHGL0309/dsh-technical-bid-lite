param([string]$InputPath, [string]$OutputPath)
$ErrorActionPreference = 'Stop'
$wordApp = $null
$wordDocument = $null
try {
    $wordApp = New-Object -ComObject Word.Application
    $wordApp.Visible = $false
    $wordApp.DisplayAlerts = 0
    $wordApp.AutomationSecurity = 3
    $wordApp.Options.UpdateLinksAtOpen = $false
    $confirmConversions = $false
    $readOnly = $true
    $addToRecentFiles = $false
    $wordDocument = $wordApp.Documents.Open([ref]$InputPath, [ref]$confirmConversions, [ref]$readOnly, [ref]$addToRecentFiles)
    $wordDocument.ExportAsFixedFormat($OutputPath, 17)
} finally {
    if ($wordDocument) {
        $saveChanges = 0
        $wordDocument.Close([ref]$saveChanges)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wordDocument)
    }
    if ($wordApp) {
        $saveChanges = 0
        $wordApp.Quit([ref]$saveChanges)
        [void][Runtime.InteropServices.Marshal]::ReleaseComObject($wordApp)
    }
}
