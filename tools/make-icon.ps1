# Draws the Cobalt logo (same design as assets/logo.svg) into assets/cobalt.ico and assets/logo.png.
# Run: powershell -ExecutionPolicy Bypass -File tools\make-icon.ps1
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$assets = Join-Path $PSScriptRoot '..\assets'

function New-Color([string]$hex) { [System.Drawing.ColorTranslator]::FromHtml($hex) }

# One layer: size in logo units (80-unit canvas), rotation, corner radius, gradient stops, reversed direction
$layers = @(
  @{ Size = 60; Angle = 0;  Radius = 5; Colors = @('#000000', '#0A0D14', '#0047AB'); Stops = @(0, 0.55, 1); Reverse = $false; Outline = $true },
  @{ Size = 46; Angle = 15; Radius = 4; Colors = @('#000000', '#0A0D14', '#1F63CC'); Stops = @(0, 0.5, 1);  Reverse = $true;  Outline = $false },
  @{ Size = 34; Angle = 30; Radius = 3; Colors = @('#000000', '#0A0D14', '#0047AB'); Stops = @(0, 0.55, 1); Reverse = $false; Outline = $false },
  @{ Size = 22; Angle = 45; Radius = 3; Colors = @('#6AA6F5', '#062052');            Stops = @(0, 1);       Reverse = $false; Outline = $false }
)

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-LogoPng([int]$pixels) {
  $bitmap = New-Object System.Drawing.Bitmap $pixels, $pixels, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bitmap)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $unit = $pixels / 64.0  # the logo spans 64 of the 80 units
  foreach ($layer in $layers) {
    $state = $g.Save()
    $g.TranslateTransform($pixels / 2, $pixels / 2)
    $g.ScaleTransform(0.94 * $unit, 1.06 * $unit)
    $g.RotateTransform($layer.Angle)
    $half = $layer.Size / 2
    $start = New-Object System.Drawing.PointF (-$half), (-$half)
    $end = New-Object System.Drawing.PointF $half, $half
    if ($layer.Reverse) { $start, $end = $end, $start }
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush $start, $end, ([System.Drawing.Color]::Black), ([System.Drawing.Color]::White)
    $blend = New-Object System.Drawing.Drawing2D.ColorBlend
    $blend.Colors = [System.Drawing.Color[]]($layer.Colors | ForEach-Object { New-Color $_ })
    $blend.Positions = [float[]]$layer.Stops
    $brush.InterpolationColors = $blend
    $path = New-RoundedRect (-$half) (-$half) $layer.Size $layer.Size $layer.Radius
    $g.FillPath($brush, $path)
    if ($layer.Outline) {
      $pen = New-Object System.Drawing.Pen (New-Color '#2A2F38'), 0.75
      $g.DrawPath($pen, $path)
      $pen.Dispose()
    }
    $brush.Dispose(); $path.Dispose()
    $g.Restore($state)
  }
  $g.Dispose()
  $stream = New-Object System.IO.MemoryStream
  $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bitmap.Dispose()
  return ,$stream.ToArray()
}

# An .ico file is a small header followed by PNG images at several sizes.
$sizes = @(256, 64, 48, 32, 16)
$images = $sizes | ForEach-Object { ,(New-LogoPng $_) }
$ico = New-Object System.IO.MemoryStream
$writer = New-Object System.IO.BinaryWriter $ico
$writer.Write([UInt16]0); $writer.Write([UInt16]1); $writer.Write([UInt16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dimension = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }
  $writer.Write([byte]$dimension); $writer.Write([byte]$dimension)
  $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([UInt16]1); $writer.Write([UInt16]32)
  $writer.Write([UInt32]$images[$i].Length); $writer.Write([UInt32]$offset)
  $offset += $images[$i].Length
}
foreach ($image in $images) { $writer.Write($image) }
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $assets 'cobalt.ico'), $ico.ToArray())
[System.IO.File]::WriteAllBytes((Join-Path $assets 'logo.png'), $images[0])
Write-Output "Wrote assets\cobalt.ico and assets\logo.png"
