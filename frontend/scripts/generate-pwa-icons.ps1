Add-Type -AssemblyName System.Drawing

$source = @'
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

public static class SineTambayIconGenerator
{
    private static GraphicsPath RoundedRect(RectangleF rect, float radius)
    {
        var path = new GraphicsPath();
        float d = radius * 2;
        path.AddArc(rect.X, rect.Y, d, d, 180, 90);
        path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
        path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
        path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
        path.CloseFigure();
        return path;
    }

    private static void FillRoundRect(Graphics graphics, Brush brush, float x, float y, float width, float height, float radius)
    {
        using (var path = RoundedRect(new RectangleF(x, y, width, height), radius))
            graphics.FillPath(brush, path);
    }

    public static void Render(int size, string outputPath)
    {
        using (var bitmap = new Bitmap(size, size, PixelFormat.Format32bppArgb))
        using (var graphics = Graphics.FromImage(bitmap))
        {
            float s = size / 512f;
            graphics.SmoothingMode = SmoothingMode.AntiAlias;
            graphics.PixelOffsetMode = PixelOffsetMode.HighQuality;
            graphics.Clear(Color.FromArgb(16, 24, 32));

            using (var background = new LinearGradientBrush(new PointF(0, 0), new PointF(size, size), Color.FromArgb(16, 24, 32), Color.FromArgb(27, 43, 56)))
                graphics.FillRectangle(background, 0, 0, size, size);

            using (var glow = new SolidBrush(Color.FromArgb(12, 245, 184, 46)))
                graphics.FillEllipse(glow, 64*s, 48*s, 384*s, 384*s);

            using (var film = new LinearGradientBrush(new PointF(76*s, 92*s), new PointF(436*s, 420*s), Color.FromArgb(255, 214, 107), Color.FromArgb(232, 117, 73)))
                FillRoundRect(graphics, film, 76*s, 92*s, 360*s, 328*s, 68*s);

            using (var screen = new SolidBrush(Color.FromArgb(17, 28, 38)))
                FillRoundRect(graphics, screen, 146*s, 132*s, 220*s, 248*s, 42*s);

            using (var holes = new SolidBrush(Color.FromArgb(24, 38, 49)))
            {
                for (int y = 128; y <= 336; y += 52)
                {
                    FillRoundRect(graphics, holes, 96*s, y*s, 22*s, 32*s, 8*s);
                    FillRoundRect(graphics, holes, 394*s, y*s, 22*s, 32*s, 8*s);
                }
            }

            using (var halo = new SolidBrush(Color.FromArgb(28, 245, 184, 46)))
                graphics.FillEllipse(halo, 130*s, 130*s, 252*s, 252*s);
            using (var playCircle = new LinearGradientBrush(new PointF(174*s, 174*s), new PointF(338*s, 338*s), Color.FromArgb(255, 241, 187), Color.FromArgb(255, 178, 85)))
                graphics.FillEllipse(playCircle, 174*s, 174*s, 164*s, 164*s);

            using (var play = new SolidBrush(Color.FromArgb(17, 28, 38)))
                graphics.FillPolygon(play, new[] {
                    new PointF(238*s, 207*s), new PointF(238*s, 305*s), new PointF(318*s, 256*s)
                });

            using (var sparkle = new SolidBrush(Color.FromArgb(255, 241, 187)))
                graphics.FillPolygon(sparkle, new[] {
                    new PointF(378*s, 76*s), new PointF(386*s, 92*s), new PointF(402*s, 100*s),
                    new PointF(386*s, 106*s), new PointF(378*s, 122*s), new PointF(372*s, 106*s),
                    new PointF(356*s, 100*s), new PointF(372*s, 94*s)
                });

            bitmap.Save(outputPath, ImageFormat.Png);
        }
    }
}
'@

Add-Type -TypeDefinition $source -ReferencedAssemblies System.Drawing
$iconDirectory = Join-Path $PSScriptRoot '..\public\icons'
foreach ($size in 192, 512, 180) {
    $file = Join-Path $iconDirectory "sinetambay-$size.png"
    [SineTambayIconGenerator]::Render($size, $file)
    Write-Output "Created $file"
}
