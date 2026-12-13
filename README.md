# Waveform GIF Studio (v3.2)

استودیو آنلاین و ابزار ساخت ویوفرم و اکولایزر متحرک (`GIF` و `MOV` با پس‌زمینه مشکی، رنگی یا کاملاً شفاف/آلفا) از فایل‌های صوتی و ویدیویی — قابل اجرا هم به صورت **نسخه آنلاین استاتیک در GitHub Pages**، هم به صورت **سرور کامل Node.js + FFmpeg** و هم با **اسکریپت پایتون خط فرمان / Termux** (`waveform_gif.py`).

## سازنده و لینک‌های پروژه

- **سازنده:** **W6W**
- **وب‌سایت سازنده:** [https://offers-pishnahadat.vercel.app](https://offers-pishnahadat.vercel.app)
- **صفحه زنده سایت (GitHub Pages):** [https://alireza123456w6w.github.io/Wave_form_maker_w6w/](https://alireza123456w6w.github.io/Wave_form_maker_w6w/)
- **مخزن گیت‌هاب (GitHub Repository):** [https://github.com/Alireza123456w6w/Wave_form_maker_w6w](https://github.com/Alireza123456w6w/Wave_form_maker_w6w)

---

## قابلیت‌ها

- **۱۴ سبک اکولایزر و ویوفرم (با پیش‌نمایش GIF واقعی):**
  `fence`, `neon`, `rounded`, `formation`, `pills`, `led`, `dots`, `rainbow`, `radial`, `siri`, `area`, `bars`, `scroll`, `scope`
- **۳۴ تم رنگی آماده + رنگ‌های سفارشی (`custom_themes` و `colors`):**
  شامل پس‌زمینه دو رنگ (`bg` تا `bg2`)، `main`، `accent`، `dim`، `glow` و `text`.
- **تحلیل دقیق صدا (`analysis`) و پیش‌نمایش بدون قفل شدن مرورگر:**
  - پردازش در Web Worker با نمایش درصد پیشرفت ۱٪ به ۱٪ (**انجام‌شده و باقی‌مانده**) و کش هوشمند در حافظه
  - مقیاس فرکانسی `linear` و `log`
  - دقت‌های `fast`, `high`, `ultra` (تحلیل دوپنجره‌ای برای فرکانس‌های بم + Zero-Padding)
  - کنترل `dynamics`، `punch`، `balance`، `smooth_bands`، `tilt`، `floor_db`، `attack_ms`، `release_ms`
- **دو زبانه کامل (فارسی RTL و انگلیسی LTR)**
- **پشتیبانی از فایل‌های بزرگ (صوتی و ویدیویی):**
  - در سرور Node.js + FFmpeg: آپلود فایل تا **۲ گیگابایت**، رمزگشایی غیرمسدودکننده بدون محدودیت بافر، استخراج استریمینگ و ساخت ZIP استریمی.
  - در نسخه استاتیک مرورگر (GitHub Pages): خواندن قطعه‌ای (Chunked) فایل‌های WAV حجیم و مدیریت هوشمند حافظه برای ترک‌های طولانی.
- **خروجی و دانلود انعطاف‌پذیر (`GIF` و `MOV`):**
  - **در GitHub Pages (حالت استاتیک بدون سرور):** آپلود مستقیم صدا/ویدیو با Web Audio API و ساخت خروجی **GIF (عادی و شفاف)** و **ویدیوی QuickTime `.mov` (عادی و آلفا شفاف با صدای اصلی)** + فایل فشرده ZIP و `config.json` تماماً در مرورگر.
  - **در سرور کامل Node.js + FFmpeg یا اسکریپت پایتون:** خروجی `GIF` با پالت ثابت + `MOV` با پس‌زمینه (`H.264 + صدا`) و `MOV` شفاف با کدک‌های `qtrle`, `prores` (4444), `png` + تکرار (`repeat`).
- **سیستم راهنمای کامل («راهنما»):**
  نمونه GIF زنده از همه ۱۴ سبک و حالت‌ها، نمایش ۳۴ تم روی بوم، راهنمای کامل تنظیمات و تولید خودکار دستور CLI و `config.json`.

---

## انتشار خودکار در GitHub Pages

این مخزن دارای ورک‌فلو آماده در مسیر `.github/workflows/deploy.yml` است که با هر Push روی شاخه `main` به طور خودکار مسیر `base` را برای `/Wave_form_maker_w6w/` تنظیم، پروژه را بیلد (`npm run build`) و روی **GitHub Pages** منتشر می‌کند:

- آدرس سایت زنده: [https://alireza123456w6w.github.io/Wave_form_maker_w6w/](https://alireza123456w6w.github.io/Wave_form_maker_w6w/)
- تنظیم مورد نیاز در مخزن گیت‌هاب: در مسیر `Settings -> Pages -> Build and deployment -> Source` گزینه **GitHub Actions** انتخاب شود.

---

## اجرای نسخه کامل محلی (Node.js + FFmpeg)

```bash
git clone https://github.com/Alireza123456w6w/Wave_form_maker_w6w.git
cd Wave_form_maker_w6w
npm install
npm run dev
```

پیش‌نیاز سرور کامل برای خروجی MOV و تبدیل فایل‌های خاص: وجود `ffmpeg` در PATH سیستم.

---

## اجرای نسخه پایتون (Termux / PC)

```bash
pkg install python python-pillow python-numpy ffmpeg
termux-setup-storage
python waveform_gif.py --style neon --theme ocean --format both
```
