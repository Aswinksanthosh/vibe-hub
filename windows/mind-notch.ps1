# Vibe Hub — Lightweight Windows Mind Notch (always-on-top top-center Dynamic Island pill)
# Zero dependencies: uses built-in Windows WPF + local ~/.vibehub/mind-ping.key (never prints keys).
# Left-click to expand/collapse tasks & sub-steps. Right-click to quit (quit before gaming!).

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase

$ErrorActionPreference = 'SilentlyContinue'
$hubDir = Join-Path $env:USERPROFILE '.vibehub'
$keyPath = Join-Path $hubDir 'mind-ping.key'
$cfgPath = Join-Path $hubDir 'config.json'

$port = 8800
if (Test-Path $cfgPath) {
  try {
    $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
    if ($cfg.port) { $port = [int]$cfg.port }
  } catch {}
}

function Get-LocalKey {
  if (Test-Path $keyPath) {
    $k = (Get-Content $keyPath -Raw).Trim()
    if ($k) { return $k }
  }
  return ''
}

[xml]$xaml = @"
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation"
        xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
        Title="Mind Notch" WindowStyle="None" AllowsTransparency="True"
        Background="Transparent" Topmost="True" ShowInTaskbar="False"
        SizeToContent="WidthAndHeight" ResizeMode="NoResize">
  <Window.ContextMenu>
    <ContextMenu>
      <MenuItem Name="MenuToggle" Header="Expand / Collapse"/>
      <MenuItem Name="MenuOpen" Header="Open /mind in Browser"/>
      <Separator/>
      <MenuItem Name="MenuQuit" Header="Quit Mind Notch"/>
    </ContextMenu>
  </Window.ContextMenu>
  <Border Name="Pill" CornerRadius="0,0,18,18" Background="#EE050C18"
          BorderBrush="#4422D3EE" BorderThickness="1.2,0,1.2,1.2"
          Padding="16,7,16,8" MinWidth="210" MaxWidth="420" Cursor="Hand">
    <Border.Effect>
      <DropShadowEffect Color="#22D3EE" BlurRadius="16" ShadowDepth="0" Opacity="0.35"/>
    </Border.Effect>
    <StackPanel>
      <StackPanel Orientation="Horizontal" VerticalAlignment="Center" HorizontalAlignment="Center">
        <Ellipse Name="Dot" Width="9" Height="9" Fill="#34D399" Margin="0,0,9,0"/>
        <TextBlock Name="MainText" Text="Ready" Foreground="#F0F8FF"
                   FontFamily="Segoe UI" FontSize="13" FontWeight="SemiBold"
                   TextTrimming="CharacterEllipsis" MaxWidth="360"/>
      </StackPanel>
      <StackPanel Name="DetailsPanel" Visibility="Collapsed" Margin="0,10,0,2">
        <Border Height="1" Background="#2294D7FF" Margin="0,0,0,8"/>
        <StackPanel Name="StepsList"/>
        <StackPanel Name="TasksList" Margin="0,4,0,0"/>
      </StackPanel>
    </StackPanel>
  </Border>
</Window>
"@

$reader = New-Object System.Xml.XmlNodeReader $xaml
$win = [Windows.Markup.XamlReader]::Load($reader)

$pill = $win.FindName('Pill')
$dot = $win.FindName('Dot')
$mainText = $win.FindName('MainText')
$details = $win.FindName('DetailsPanel')
$stepsList = $win.FindName('StepsList')
$tasksList = $win.FindName('TasksList')
$menuToggle = $win.FindName('MenuToggle')
$menuOpen = $win.FindName('MenuOpen')
$menuQuit = $win.FindName('MenuQuit')

$script:expanded = $false

function Center-Top {
  $sw = [System.Windows.SystemParameters]::PrimaryScreenWidth
  $win.UpdateLayout()
  $win.Left = [Math]::Round(($sw - $win.ActualWidth) / 2)
  $win.Top = 0
}

function Toggle-Expand {
  $script:expanded = -not $script:expanded
  $details.Visibility = if ($script:expanded) { 'Visible' } else { 'Collapsed' }
  Center-Top
}

$pill.Add_MouseLeftButtonUp({ Toggle-Expand })
$menuToggle.Add_Click({ Toggle-Expand })
$menuOpen.Add_Click({ Start-Process "http://127.0.0.1:$port/mind" })
$menuQuit.Add_Click({ $win.Close() })
$win.Add_ContentRendered({ Center-Top })
$win.Add_SizeChanged({ Center-Top })

$brushConv = New-Object System.Windows.Media.BrushConverter
$colors = @{
  idle     = '#34D399'
  complete = '#34D399'
  thinking = '#C084FC'
  coding   = '#22D3EE'
  testing  = '#FBBF24'
  melting  = '#F472B6'
  error    = '#FB7185'
}

$timer = New-Object System.Windows.Threading.DispatcherTimer
$timer.Interval = [TimeSpan]::FromMilliseconds(700)
$timer.Add_Tick({
  $key = Get-LocalKey
  if (-not $key) { return }
  try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/mind/state" -Method Post `
      -Headers @{ Authorization = "Bearer $key"; 'Content-Type' = 'application/json' } `
      -Body '{}' -TimeoutSec 2
    $ph = if ($res.phase) { [string]$res.phase } else { 'idle' }
    $hex = if ($colors.ContainsKey($ph)) { $colors[$ph] } else { '#22D3EE' }
    $dot.Fill = $brushConv.ConvertFromString($hex)
    $pill.BorderBrush = $brushConv.ConvertFromString($hex)
    $pill.Effect.Color = [System.Windows.Media.ColorConverter]::ConvertFromString($hex)

    if ($ph -eq 'idle' -or $ph -eq 'complete') {
      $mainText.Text = if ($res.headline -and $res.headline -ne 'Listening' -and $ph -eq 'complete') { "Done: $($res.headline)" } else { 'Ready' }
    } else {
      $label = $ph.ToUpper()
      $hl = if ($res.headline -and $res.headline -ne 'Listening') { " - $($res.headline)" } else { '' }
      $mainText.Text = "$label$hl"
    }

    if ($script:expanded) {
      $stepsList.Children.Clear()
      if ($res.steps) {
        foreach ($st in $res.steps) {
          $tb = New-Object System.Windows.Controls.TextBlock
          $prefix = if ($st.status -eq 'done') { '[ok] ' } elseif ($st.status -eq 'running') { '[..] ' } else { '[  ] ' }
          $tb.Text = "$prefix$($st.text)"
          $tb.Foreground = $brushConv.ConvertFromString($(if ($st.status -eq 'done') { '#6EE7B7' } else { '#E0F2FE' }))
          $tb.FontSize = 11.5
          $tb.Margin = '0,2,0,2'
          $tb.TextWrapping = 'Wrap'
          $tb.MaxWidth = 370
          [void]$stepsList.Children.Add($tb)
        }
      }
      $tasksList.Children.Clear()
      if ($res.tasks) {
        $i = 0
        foreach ($t in $res.tasks) {
          if ($t.status -eq 'done') { continue }
          $i++
          $tb = New-Object System.Windows.Controls.TextBlock
          $tb.Text = "FILE 0$i  $($t.title)"
          $tb.Foreground = $brushConv.ConvertFromString('#94C5E8')
          $tb.FontSize = 11
          $tb.Margin = '0,2,0,1'
          $tb.TextTrimming = 'CharacterEllipsis'
          $tb.MaxWidth = 370
          [void]$tasksList.Children.Add($tb)
        }
      }
    }
    Center-Top
  } catch {
    $dot.Fill = $brushConv.ConvertFromString('#EF4444')
    $mainText.Text = 'Hub offline'
  }
})
$timer.Start()

[void]$win.ShowDialog()
