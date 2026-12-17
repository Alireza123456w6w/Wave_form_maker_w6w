# Waveform GIF Studio (v3.2)

[![Live Demo — GitHub Pages](https://img.shields.io/badge/Live_Demo-GitHub_Pages-2ea44f?style=flat-square)](https://alireza123456w6w.github.io/Wave_form_maker_w6w/) [![Made by W6W](https://img.shields.io/badge/Made_by-W6W-blueviolet?style=flat-square)](https://offers-pishnahadat.vercel.app/) [![Languages](https://img.shields.io/badge/UI-FA%20%7C%20EN-informational?style=flat-square)](https://alireza123456w6w.github.io/Wave_form_maker_w6w/) [![Version](https://img.shields.io/badge/Version-3.2-blue?style=flat-square)](https://github.com/Alireza123456w6w/Wave_form_maker_w6w)

استودیو آنلاین و ابزار ساخت ویوفرم و اکولایزر متحرک (`GIF` و `MOV` با پس‌زمینه مشکی، رنگی یا کاملاً شفاف/آلفا) از فایل‌های صوتی و ویدیویی — قابل اجرا هم به صورت **نسخه آنلاین استاتیک در GitHub Pages**، هم به صورت **سرور کامل Node.js + FFmpeg** و هم با **اسکریپت پایتون خط فرمان / Termux** (`waveform_gif.py`).

**English:** Waveform GIF Studio is an online waveform maker and animated equalizer generator that turns audio and video files into `GIF` and `MOV` animations (including fully transparent alpha output) — available as a **static web app on GitHub Pages**, a **full Node.js + FFmpeg server**, and a **Python CLI / Termux script** (`waveform_gif.py`).

## پیش‌نمایش سبک‌ها (Preview)

| neon | radial | siri | scope |
|---|---|---|---|
| ![neon waveform style](https://alireza123456w6w.github.io/Wave_form_maker_w6w/guide-gifs/style_neon.gif) | ![radial waveform style](https://alireza123456w6w.github.io/Wave_form_maker_w6w/guide-gifs/style_radial.gif) | ![siri waveform style](https://alireza123456w6w.github.io/Wave_form_maker_w6w/guide-gifs/style_siri.gif) | ![scope waveform style](https://alireza123456w6w.github.io/Wave_form_maker_w6w/guide-gifs/style_scope.gif) |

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

## English

**Waveform GIF Studio** — a free online waveform maker and animated audio equalizer generator. Turn any audio or video file into a `GIF` or `MOV` animation, including fully transparent (alpha channel) output that drops perfectly onto any background — no installation, runs entirely in your browser.

### Features

- 14 waveform styles with real GIF previews (fence, neon, rounded, formation, pills, led, dots, rainbow, radial, siri, area, bars, scroll, scope)
- 34 built-in color themes + custom theme builder (two-color background, main / accent / dim / glow / text)
- Color modes: solid, gradient, frequency, rainbow, mirror, transparent
- Output: normal GIF, transparent GIF, QuickTime MOV (H.264 + audio) and transparent MOV (qtrle / ProRes 4444 / png)
- High-accuracy audio analysis (linear / log frequency scale, fast / high / ultra precision, dynamics / punch / balance / smoothing controls)
- Bilingual UI: Persian (RTL) and English (LTR)
- Three runtimes: static web app (GitHub Pages), Node.js + FFmpeg server (uploads up to 2 GB), and Python CLI (`waveform_gif.py`, Termux-friendly)
- Built-in interactive guide with live GIF samples of every style and theme, plus automatic CLI command and `config.json` generation

### Links

- Live app: <https://alireza123456w6w.github.io/Wave_form_maker_w6w/>
- Repository: <https://github.com/Alireza123456w6w/Wave_form_maker_w6w>
- Author (W6W): <https://offers-pishnahadat.vercel.app/>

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

## اجرای نسخه پایتون (Termux / PC)

```bash
pkg install python python-pillow python-numpy ffmpeg
termux-setup-storage
python waveform_gif.py --style neon --theme ocean --format both
```

---

## حمایت از پروژه (Support)

اگر این پروژه برایتان مفید بود، لطفاً یک **Star** در گیت‌هاب بدهید و آن را با دوستان و در شبکه‌های اجتماعی به اشتراک بگذارید — این کار به معروف‌تر شدن پروژه کمک می‌کند.

If you find this project useful, please **star** the repository on GitHub and share it with your friends — it really helps the project grow.

## کلمات کلیدی (Keywords / Topics)

`waveform` `waveform maker` `waveform generator` `waveform gif` `audio visualizer` `music visualizer` `audio spectrum` `equalizer animation` `animated equalizer` `transparent gif` `gif maker` `mov alpha` `prores 4444` `ffmpeg` `web audio api` `react` `vite` `typescript` `tailwindcss` `python` `termux` `ویوفرم` `ساخت ویوفرم` `ویوفرم متحرک` `اکولایزر متحرک` `اکولایزر صدا` `ویژوالایزر صدا` `ساخت اکولایزر` `W6W` `Alireza123456w6w`
