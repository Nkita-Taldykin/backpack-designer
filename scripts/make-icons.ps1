# Builds build/icon.png and build/icon.ico from assets/icon-source.png.
# Scaling is nearest-neighbor only, so pixel art stays crisp.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$sourcePath = Join-Path $root 'assets\icon-source.png'
$pngPath = Join-Path $root 'build\icon.png'
$icoPath = Join-Path $root 'build\icon.ico'

if (-not (Test-Path -LiteralPath $sourcePath)) {
  [Console]::Error.WriteLine('Icon source was not found: assets/icon-source.png')
  exit 1
}

$code = @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public static class IconMaker {
  public static void Make(string sourcePath, string pngPath, string icoPath) {
    using (var loaded = new Bitmap(sourcePath)) {
      if (loaded.Width != loaded.Height || loaded.Width < 256) {
        throw new InvalidOperationException(
          "Icon source must be square and at least 256 pixels. Got " + loaded.Width + "x" + loaded.Height + ". Nothing was written.");
      }

      int stride;
      byte[] raw = ReadBgra(loaded, out stride);
      int[] sizes = new int[] { 16, 24, 32, 48, 64, 128, 256 };
      byte[][] images = new byte[sizes.Length][];
      byte[] png = null;
      for (int i = 0; i < sizes.Length; i++) {
        byte[] scaled = ScaleNearest(raw, stride, loaded.Width, loaded.Height, sizes[i]);
        images[i] = IcoBitmap(scaled, sizes[i]);
        if (sizes[i] == 256) png = PngBytes(scaled, 256);
      }

      Directory.CreateDirectory(Path.GetDirectoryName(pngPath));
      WriteAtomically(pngPath, png);
      WriteAtomically(icoPath, PackIco(sizes, images));
    }
  }

  static byte[] ReadBgra(Bitmap source, out int stride) {
    using (var bmp = new Bitmap(source.Width, source.Height, PixelFormat.Format32bppArgb)) {
      using (var g = Graphics.FromImage(bmp)) {
        g.CompositingMode = CompositingMode.SourceCopy;
        g.InterpolationMode = InterpolationMode.NearestNeighbor;
        g.PixelOffsetMode = PixelOffsetMode.Half;
        g.SmoothingMode = SmoothingMode.None;
        g.DrawImage(source, new Rectangle(0, 0, source.Width, source.Height));
      }
      var rect = new Rectangle(0, 0, bmp.Width, bmp.Height);
      var data = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
      try {
        stride = data.Stride;
        byte[] bytes = new byte[stride * bmp.Height];
        Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
        return bytes;
      } finally {
        bmp.UnlockBits(data);
      }
    }
  }

  static byte[] ScaleNearest(byte[] src, int stride, int srcW, int srcH, int size) {
    byte[] dst = new byte[size * size * 4];
    for (int y = 0; y < size; y++) {
      int sy = Math.Min(srcH - 1, (int)Math.Floor((y + 0.5) * srcH / size));
      int row = sy * stride;
      for (int x = 0; x < size; x++) {
        int sx = Math.Min(srcW - 1, (int)Math.Floor((x + 0.5) * srcW / size));
        int si = row + sx * 4;
        int di = (y * size + x) * 4;
        dst[di] = src[si];
        dst[di + 1] = src[si + 1];
        dst[di + 2] = src[si + 2];
        dst[di + 3] = src[si + 3];
      }
    }
    return dst;
  }

  static byte[] PngBytes(byte[] bgra, int size) {
    using (var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb)) {
      var rect = new Rectangle(0, 0, size, size);
      var data = bmp.LockBits(rect, ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
      try {
        for (int y = 0; y < size; y++) {
          Marshal.Copy(bgra, y * size * 4, IntPtr.Add(data.Scan0, y * data.Stride), size * 4);
        }
      } finally {
        bmp.UnlockBits(data);
      }
      using (var ms = new MemoryStream()) {
        bmp.Save(ms, ImageFormat.Png);
        return ms.ToArray();
      }
    }
  }

  static byte[] IcoBitmap(byte[] topDown, int size) {
    int xor = size * size * 4;
    int maskRow = ((size + 31) / 32) * 4;
    int mask = maskRow * size;
    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms)) {
      bw.Write(40);
      bw.Write(size);
      bw.Write(size * 2);
      bw.Write((ushort)1);
      bw.Write((ushort)32);
      bw.Write(0);
      bw.Write(xor + mask);
      bw.Write(0);
      bw.Write(0);
      bw.Write(0);
      bw.Write(0);
      for (int y = size - 1; y >= 0; y--) {
        bw.Write(topDown, y * size * 4, size * 4);
      }
      bw.Write(new byte[mask]);
      bw.Flush();
      return ms.ToArray();
    }
  }

  static byte[] PackIco(int[] sizes, byte[][] images) {
    using (var ms = new MemoryStream())
    using (var bw = new BinaryWriter(ms)) {
      bw.Write((ushort)0);
      bw.Write((ushort)1);
      bw.Write((ushort)sizes.Length);
      int offset = 6 + 16 * sizes.Length;
      for (int i = 0; i < sizes.Length; i++) {
        byte side = (byte)(sizes[i] >= 256 ? 0 : sizes[i]);
        bw.Write(side);
        bw.Write(side);
        bw.Write((byte)0);
        bw.Write((byte)0);
        bw.Write((ushort)1);
        bw.Write((ushort)32);
        bw.Write(images[i].Length);
        bw.Write(offset);
        offset += images[i].Length;
      }
      for (int i = 0; i < images.Length; i++) bw.Write(images[i]);
      bw.Flush();
      return ms.ToArray();
    }
  }

  static void WriteAtomically(string path, byte[] bytes) {
    string temp = path + ".tmp";
    File.WriteAllBytes(temp, bytes);
    if (File.Exists(path)) File.Delete(path);
    File.Move(temp, path);
  }
}
'@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing.dll

try {
  [IconMaker]::Make($sourcePath, $pngPath, $icoPath)
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}

Write-Output 'Wrote build/icon.png and build/icon.ico'
