# Waveform GIF Studio (v3.2)

ساخت ویوفرم و اکولایزر متحرک (`GIF` و `MOV` با پس‌زمینه مشکی، رنگی یا کاملاً شفاف/آلفا) از فایل‌های صوتی و ویدیویی — هم به صورت **اسکریپت پایتون خط فرمان / Termux** (`waveform_gif.py`) و هم به صورت **وب‌اپلیکیشن و استودیوی آنلاین** با پیش‌نمایش زنده و خروجی FFmpeg.

## قابلیت‌ها

- **۱۴ سبک اکولایزر و ویوفرم:**
  `fence`, `neon`, `rounded`, `formation`, `pills`, `led`, `dots`, `rainbow`, `radial`, `siri`, `area`, `bars`, `scroll`, `scope`
- **۳۴ تم رنگی آماده + رنگ‌های سفارشی (`custom_themes` و `colors`):**
  شامل پس‌زمینه دو رنگ (`bg` تا `bg2`)، `main`، `accent`، `dim`، `glow` و `text`.
- **تحلیل دقیق صدا (`analysis`):**
  - مقیاس فرکانسی `linear` و `log`
  - دقت‌های `fast`, `high`, `ultra` (تحلیل دوپنجره‌ای برای فرکانس‌های بم + Zero-Padding)
  - کنترل `dynamics`، `punch`، `balance`، `smooth_bands`، `tilt`، `floor_db`، `attack_ms`، `release_ms`
- **خروجی‌های حرفه‌ای:**
  - `GIF` با پالت ثابت (بدون پرش رنگ) + نسخه شفاف
  - `MOV` با پس‌زمینه (H.264 + صدا) و `MOV` شفاف با کدک‌های `qtrle`, `prores` (4444), `png` + تکرار (`repeat`)
  - نوار پیشرفت (`progress_bar`) و متن با متغیرهای `{name}`, `{time}`, `{total}`
- **سیستم راهنمای کامل («راهنما»):**
  نمونه زنده از همه سبک‌ها و همه رنگ‌ها + راهنمای کامل تنظیمات و تولید خودکار دستور CLI و فایل `config.json`.

## اجرای نسخه وب

```bash
npm install
npm run dev
```

پیش‌نیاز سرور: `ffmpeg` در PATH سیستم نصب باشد.

## اجرای نسخه پایتون (Termux / PC)

```bash
pkg install python python-pillow python-numpy ffmpeg
python waveform_gif.py --style neon --theme ocean --format both
```
