# Called from smoke.mjs only. Load the actual binaries in fresh STA processes.
$ErrorActionPreference = 'Stop'
if ((Get-Location).Path -ne $env:PILOT_DIR -or (Split-Path -Leaf $env:PILOT_DIR) -notlike 'cw-test-*') {
    throw 'Disposable directory required'
}
$app = Join-Path $env:PILOT_DIR 'App'
$link = Join-Path $env:PILOT_DIR 'Test.lnk'
if ($env:PILOT_ACTION -in 'install','remove','interrupt') {
    [Reflection.Assembly]::LoadFrom($env:PILOT_SETUP) | Out-Null
    if ($env:PILOT_ACTION -eq 'interrupt') {
        # Keep a real Windows handle open across the first rename attempt.
        $handle = [IO.File]::OpenRead((Join-Path $app 'CompanyWatch.exe'))
        $worker = [PowerShell]::Create()
        try {
            [void]$worker.AddScript('param($file) Start-Sleep -Milliseconds 400; $file.Dispose()').AddArgument($handle)
            $task = $worker.BeginInvoke()
            [Setup]::MoveInstallDirectory($app, $app + '.previous')
            [void]$worker.EndInvoke($task)
            if ($worker.HadErrors) { throw 'Temporary lock was not released' }
        } finally {
            $handle.Dispose()
            $worker.Dispose()
        }
        return
    }
    [Setup]::Change($app, $link, ($env:PILOT_ACTION -eq 'remove'))
    return
}

Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()
[Reflection.Assembly]::LoadFrom((Join-Path $app CompanyWatch.exe)) | Out-Null
$env:Path = "$env:SystemRoot\System32"
$env:WATCH_OLLAMA_MODEL = ''
$window = [Launcher]::new((Join-Path $env:PILOT_DIR 'Test data'), $false)
$window.ShowInTaskbar = $false
$window.Opacity = 0
$window.Show()
$controls = $window.Controls
function Wait-ForWindow([scriptblock]$ready) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    do {
        [Windows.Forms.Application]::DoEvents()
        if ($timer.Elapsed.TotalSeconds -gt 40) { throw $controls['status'].Text }
        Start-Sleep -Milliseconds 30
    } until (& $ready)
}
try {
    if ($env:PILOT_ACTION -in 'serve', 'close') {
        if ($controls['folder'].AccessibilityObject.Name -ne 'Selected workspace') { throw 'Missing folder label' }
        foreach ($button in $controls) {
            if ($button -isnot [Windows.Forms.Button]) { continue }
            if (!$button.TabStop -or !$button.AccessibilityObject.Name) { throw "Inaccessible button $($button.Name)" }
        }
        $controls['guide'].PerformClick()
        $guide = $window.OwnedForms[0]
        if ($guide.Controls[0].AccessibilityObject.Name -ne 'First inquiry guide') { throw 'Missing guide label' }
        if ($guide.Name -ne 'guide' -or !$guide.Controls[0].ReadOnly -or $guide.Controls[0].Text -notmatch 'Ready for human review') { throw 'Missing guide' }
        $guide.Close()
        $controls['start'].PerformClick()
        Wait-ForWindow { $controls['stop'].Enabled -or $controls['start'].Enabled }
        if ($controls['status'].Text -notmatch '(http://127\.0\.0\.1:\d+)') {
            throw $controls['status'].Text
        }
        $url = $Matches[1]
        if (!$controls['copy'].Enabled -or $controls['backup'].Enabled) { throw 'Control state' }
        $image = [Drawing.Bitmap]::new($window.Width, $window.Height)
        # Keep temporary OS account paths out of screenshot artifacts.
        $original = $controls['folder'].Text
        try {
            $controls['folder'].Text = 'C:\Example\Practice workspace'
            $window.DrawToBitmap($image, [Drawing.Rectangle]::new(0, 0, $window.Width, $window.Height))
        } finally {
            $controls['folder'].Text = $original
        }
        $image.Save($env:PILOT_IMAGE, [Drawing.Imaging.ImageFormat]::Png)
        $image.Dispose()
        [IO.File]::WriteAllText((Join-Path $env:PILOT_DIR 'ready'), $url)
        Wait-ForWindow { Test-Path -LiteralPath done }
        if ($env:PILOT_ACTION -eq 'close') {
            $window.Close()
            Wait-ForWindow { !$window.Visible }
            Write-Output 'Stopped'
            return
        }
        $controls['stop'].PerformClick()
    } else {
        $copies = [IO.Directory]::CreateDirectory((Join-Path $env:PILOT_DIR 'Copies'))
        $destination = if ($env:PILOT_ACTION -eq 'reconcile') {
            Join-Path $env:PILOT_DIR 'Test data\Workspace'
        } else { $copies.FullName }
        $window.Run($env:PILOT_ACTION, $env:PILOT_FROM, $destination)
    }
    Wait-ForWindow { $controls['choose'].Enabled }
    Write-Output $controls['status'].Text
} finally {
    if ($window.Visible) {
        $window.Close()
        Wait-ForWindow { !$window.Visible }
    }
    $window.Dispose()
}
