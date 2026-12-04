param(
  [string]$Source = "assets\brand\Nexus logo background removed.png",
  [double]$Fill = 0.9
)
# Makes Nexus's icons from a logo on a transparent background (Will, 4 December 2026, DEC-128):
# the N, centred and filling $Fill of the side, as
#   - the window, taskbar and installer icon: apps/desktop/assets/icon.ico (16 to 256 px) and icon.png;
#   - the favicons: apps/web/public/favicon.ico (16, 32, 48 px) and favicon.png (64 px);
#   - the side bar mark: apps/web/public/logo.png (256 px).
# The Apple touch icon keeps its opaque tile, as iOS fills transparency with black.
# Run from the repository:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\brand-icons.ps1
# It uses .NET's System.Drawing, which Windows has, so it adds no dependency. Pixels are scaled
# premultiplied, so the N's edges keep their colour instead of a dark fringe.
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
public static class NexusBrandIcons {
  // The box of every pixel more opaque than alpha.
  public static Rectangle Bounds(Bitmap b, int alpha) {
    var data = b.LockBits(new Rectangle(0, 0, b.Width, b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    byte[] px = new byte[data.Stride * b.Height];
    System.Runtime.InteropServices.Marshal.Copy(data.Scan0, px, 0, px.Length);
    b.UnlockBits(data);
    int minX = b.Width, minY = b.Height, maxX = -1, maxY = -1;
    for (int y = 0; y < b.Height; y++)
      for (int x = 0; x < b.Width; x++)
        if (px[y * data.Stride + x * 4 + 3] > alpha) {
          if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
    if (maxX < 0) throw new Exception("The source has no opaque pixels.");
    return Rectangle.FromLTRB(minX, minY, maxX + 1, maxY + 1);
  }
  public static Bitmap Premultiplied(Bitmap src) {
    var outB = new Bitmap(src.Width, src.Height, PixelFormat.Format32bppPArgb);
    using (var g = Graphics.FromImage(outB)) {
      g.Clear(Color.Transparent);
      g.DrawImage(src, new Rectangle(0, 0, src.Width, src.Height));
    }
    return outB;
  }
  public static Bitmap Square(Bitmap src, RectangleF area, int size) {
    var outB = new Bitmap(size, size, PixelFormat.Format32bppPArgb);
    using (var g = Graphics.FromImage(outB))
    using (var ia = new ImageAttributes()) {
      g.Clear(Color.Transparent);
      g.InterpolationMode = InterpolationMode.HighQualityBicubic;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      g.CompositingQuality = CompositingQuality.HighQuality;
      ia.SetWrapMode(WrapMode.Clamp);
      g.DrawImage(src, new Rectangle(0, 0, size, size), area.X, area.Y, area.Width, area.Height, GraphicsUnit.Pixel, ia);
    }
    return outB;
  }
  public static byte[] Png(Bitmap b) { using (var m = new MemoryStream()) { b.Save(m, ImageFormat.Png); return m.ToArray(); } }
  public static void Ico(string path, List<byte[]> pngs, int[] sizes) {
    using (var f = new FileStream(path, FileMode.Create))
    using (var w = new BinaryWriter(f)) {
      w.Write((short)0); w.Write((short)1); w.Write((short)pngs.Count);
      int offset = 6 + 16 * pngs.Count;
      for (int i = 0; i < pngs.Count; i++) {
        w.Write((byte)(sizes[i] >= 256 ? 0 : sizes[i])); w.Write((byte)(sizes[i] >= 256 ? 0 : sizes[i]));
        w.Write((byte)0); w.Write((byte)0); w.Write((short)1); w.Write((short)32);
        w.Write(pngs[i].Length); w.Write(offset); offset += pngs[i].Length;
      }
      foreach (var p in pngs) w.Write(p);
    }
  }
}
"@

$repo = Split-Path -Parent $PSScriptRoot
$sourcePath = if ([IO.Path]::IsPathRooted($Source)) { $Source } else { Join-Path $repo $Source }
$original = [System.Drawing.Bitmap]::FromFile($sourcePath)
$n = [NexusBrandIcons]::Bounds($original, 24)
"The N: x {0} to {1}, y {2} to {3} ({4} x {5}) in {6} x {7}" -f $n.Left, $n.Right, $n.Top, $n.Bottom, $n.Width, $n.Height, $original.Width, $original.Height
$src = [NexusBrandIcons]::Premultiplied($original)
$original.Dispose()
$side = [Math]::Max($n.Width, $n.Height) / $Fill
$cx = $n.Left + $n.Width / 2.0; $cy = $n.Top + $n.Height / 2.0
$area = New-Object System.Drawing.RectangleF ([float]($cx - $side / 2)), ([float]($cy - $side / 2)), ([float]$side), ([float]$side)

function Save-Png([System.Drawing.Bitmap]$b, [string]$path) {
  [IO.File]::WriteAllBytes($path, [NexusBrandIcons]::Png($b))
  "{0} {1} px, {2:N0} bytes" -f (Resolve-Path -Relative $path), $b.Width, (Get-Item $path).Length
}
function Save-Ico([int[]]$sizes, [string]$path) {
  $list = New-Object 'System.Collections.Generic.List[byte[]]'
  foreach ($s in $sizes) { $list.Add([NexusBrandIcons]::Png($icons[$s])) }
  [NexusBrandIcons]::Ico($path, $list, $sizes)
  "{0} {1} px, {2:N0} bytes" -f (Resolve-Path -Relative $path), ($sizes -join ", "), (Get-Item $path).Length
}

Push-Location $repo
try {
  $icons = @{}
  foreach ($s in 16, 24, 32, 48, 64, 128, 256) { $icons[$s] = [NexusBrandIcons]::Square($src, $area, $s) }
  Save-Ico ([int[]](16, 24, 32, 48, 64, 128, 256)) "apps\desktop\assets\icon.ico"
  Save-Png $icons[256] "apps\desktop\assets\icon.png"
  Save-Ico ([int[]](16, 32, 48)) "apps\web\public\favicon.ico"
  Save-Png $icons[64] "apps\web\public\favicon.png"
  Save-Png $icons[256] "apps\web\public\logo.png"
} finally {
  Pop-Location
  $src.Dispose()
}
