"""Tạo ảnh xem trước Open Graph 1200x630 (public/og-image.png). Chạy: python scripts/make_og_image.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
FONT_DIR = Path("C:/Windows/Fonts")


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_DIR / name), size)


img = Image.new("RGB", (W, H), "#F8FAFC")
d = ImageDraw.Draw(img)
d.rectangle([0, 0, W, 16], fill="#1D4ED8")
d.rounded_rectangle([70, 90, 150, 170], radius=18, fill="#1D4ED8")
d.text((110, 130), "12", font=font("segoeuib.ttf", 40), fill="white", anchor="mm")
d.text((175, 130), "Web Thi Thử 12", font=font("segoeuib.ttf", 44), fill="#0F172A", anchor="lm")

d.text((70, 260), "Thi thử lớp 12 miễn phí", font=font("segoeuib.ttf", 78), fill="#0F172A")
d.text((70, 360), "Đề Tốt nghiệp THPT và SPT (ĐHSP Hà Nội)", font=font("segoeui.ttf", 40), fill="#334155")
d.text((70, 420), "Chấm điểm tự động • Lời giải chi tiết • AI chấm tự luận", font=font("segoeui.ttf", 34), fill="#475569")

x = 70
for label, bg, fg in (("THPT", "#DBEAFE", "#1E3A8A"), ("SPT", "#FEF3C7", "#78350F")):
    f = font("segoeuib.ttf", 34)
    tw = d.textlength(label, font=f)
    d.rounded_rectangle([x, 510, x + tw + 50, 570], radius=12, fill=bg)
    d.text((x + 25, 540), label, font=f, fill=fg, anchor="lm")
    x += tw + 75

d.text((W - 70, 540), "web-thi-thu.vercel.app", font=font("segoeui.ttf", 30), fill="#64748B", anchor="rm")

out = Path("public")
out.mkdir(exist_ok=True)
img.save(out / "og-image.png", optimize=True)
print("OK", out / "og-image.png")
