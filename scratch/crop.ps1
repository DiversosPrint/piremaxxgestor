Add-Type -AssemblyName System.Drawing

$src = [System.Drawing.Image]::FromFile('D:\Print\vagas_patio\public\imagens\patio-print-sem-veiculos.png')
$w = $src.Width
$h = $src.Height

function Crop-Area($x, $y, $cw, $ch, $name) {
    $crop = New-Object System.Drawing.Bitmap $cw, $ch
    $g = [System.Drawing.Graphics]::FromImage($crop)
    $rectSrc = New-Object System.Drawing.Rectangle $x, $y, $cw, $ch
    $rectDst = New-Object System.Drawing.Rectangle 0, 0, $cw, $ch
    $g.DrawImage($src, $rectDst, $rectSrc, [System.Drawing.GraphicsUnit]::Pixel)
    $crop.Save("g:\Clone\scratch\crop_${name}.png", [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose()
    $crop.Dispose()
}

# 1. Whole central area (showing both left and right bays of the center block)
Crop-Area 400 100 500 450 "center_block"
# 2. Top-left area
Crop-Area 0 0 600 450 "top_left"
# 3. Bottom row
Crop-Area 150 500 850 250 "bottom_row"

$src.Dispose()
Write-Output "Crops generated."

