#!/usr/bin/env python3
"""Waveform GIF maker  v3.2

Put audio or video files in the input folder -> get animated waveform GIFs / MOVs in the output folder.
The WHOLE length of the file is used.  Per file you get: NAME_style.gif (black background, opens anywhere),
NAME_style_transparent.gif (no background), NAME_style.mov (with background AND your sound - to see and hear it)
and NAME_style_transparent.mov (no background).  EVERYTHING can be changed in config.json.
On the first run the folder راهنما is made: pictures of every colour theme and style + a Persian guide.

    Movies/Waveform GIF/
        input/          <- put your audio (.mp3 .wav .m4a .ogg .opus .flac ...) or video (.mp4 .mov .mkv ...) here
        output/         <- the finished .gif / .mov files appear here
        config.json     <- all the settings (created on first run)
        config_help.txt <- what every setting does

Styles (like an online visualizer):
    fence      thin white spectrum bars standing on a line: bass left, treble right (the classic look)
    neon       fat rounded bars with a colour gradient and floating peak caps
    rounded    rounded spectrum bars          formation  rounded bars growing up AND down from the middle
    pills      a few big pills                led        LED meter blocks
    dots       dot matrix equalizer           rainbow    a rainbow of rounded bars
    radial     bars around a circle           siri       flowing multi-colour ribbon lines
    area       smooth filled spectrum curve   bars       whole waveform + moving playhead
    scroll     bars scroll past a line        scope      oscilloscope line

Usage (Termux):
    python waveform_gif.py                          every file in input/ -> GIF + MOV, with and without background
    python waveform_gif.py --theme ocean            a colour theme (about 35 of them, see راهنما/رنگ_ها.png)
    python waveform_gif.py --theme neon,ice,gold    several themes at once  (or: --theme all)
    python waveform_gif.py --set analysis.precision=ultra --set analysis.punch=0.6   sharper sound analysis
    python waveform_gif.py --guide                  make the examples folder again
    python waveform_gif.py --style radial --size 500x500
    python waveform_gif.py --format mov             MOV with alpha (ProRes 4444) - or  --format both  for GIF + MOV
    python waveform_gif.py --transparent            only the version with no background
    python waveform_gif.py --solid                  only the version with a background
    python waveform_gif.py --theme neon --color ff8800 --bg 000000
    python waveform_gif.py --seconds 30 --start 60  only 30 s from second 60 (default: the whole file)
    python waveform_gif.py --set fence.count=80 --set analysis.max_frames=4000   ANY config option, one run only
    python waveform_gif.py song.mp3 clip.mp4        just these files
    python waveform_gif.py --list                   styles, themes and every option
    python waveform_gif.py --reset-config           put back the default config.json (old one kept as .bak)

Priority: command line  >  config.json  >  built-in defaults.
Needs (Termux):  pkg install python python-pillow ffmpeg ;  termux-setup-storage  (once)
"""
import argparse
import array
import cmath
import colorsys
import copy
import json
import math
import os
import random
import re
import shutil
import subprocess
import sys
import time
import zlib

# ---------------- settings ----------------
VERSION = "3.2"
CONFIG_VERSION = 5
FOLDER_NAME = "Waveform GIF"
HOME = os.path.expanduser("~")
FONT_FILE = os.path.join(HOME, "font.ttf")      # optional: put a bold .ttf here to change the text font
AUDIO_EXT = (".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".flac", ".wma", ".amr",
             ".aiff", ".aif", ".mka")
VIDEO_EXT = (".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".3gp", ".flv", ".ts", ".mpg",
             ".mpeg", ".wmv")
SR = 16000            # sample rate the audio is decoded to (set by "precision" in analysis)
GUIDE_DIR = "راهنما"   # folder with examples, made on the first run
# ------------------------------------------

# bg = background (only when not transparent) | main = main colour | accent = highlight / top of gradients
THEMES = {
    # neutral
    "white":       dict(bg=(0, 0, 0), main=(255, 255, 255), accent=(120, 200, 255)),
    "mono":        dict(bg=(10, 10, 12), main=(235, 235, 240), accent=(255, 60, 70)),
    "gray":        dict(bg=(16, 16, 16), main=(160, 160, 160), accent=(255, 255, 255)),
    "steel":       dict(bg=(12, 14, 18), main=(170, 185, 200), accent=(255, 255, 255)),
    "midnight":    dict(bg=(2, 2, 14), main=(110, 120, 200), accent=(230, 230, 255)),
    "sand":        dict(bg=(24, 18, 10), main=(240, 200, 140), accent=(255, 240, 210)),
    "light":       dict(bg=(245, 245, 248), main=(30, 30, 40), accent=(255, 60, 110)),
    "paper":       dict(bg=(250, 246, 238), main=(60, 50, 40), accent=(200, 60, 40)),
    # cool
    "ice":         dict(bg=(5, 13, 36), main=(0, 200, 255), accent=(255, 255, 255)),
    "sky":         dict(bg=(10, 20, 40), main=(120, 200, 255), accent=(255, 255, 255)),
    "ocean":       dict(bg=(2, 12, 24), main=(0, 170, 255), accent=(0, 255, 200)),
    "aqua":        dict(bg=(0, 16, 18), main=(0, 230, 210), accent=(180, 255, 250)),
    "royal":       dict(bg=(4, 6, 28), main=(80, 110, 255), accent=(200, 210, 255)),
    # green
    "mint":        dict(bg=(6, 20, 16), main=(110, 255, 190), accent=(230, 255, 240)),
    "emerald":     dict(bg=(0, 16, 10), main=(20, 200, 120), accent=(170, 255, 210)),
    "forest":      dict(bg=(6, 16, 8), main=(80, 200, 90), accent=(200, 255, 120)),
    "toxic":       dict(bg=(3, 16, 10), main=(60, 255, 130), accent=(210, 255, 60)),
    "acid":        dict(bg=(10, 14, 0), main=(190, 255, 0), accent=(255, 255, 100)),
    "matrix":      dict(bg=(0, 10, 0), main=(0, 255, 70), accent=(190, 255, 200)),
    # warm
    "sunset":      dict(bg=(28, 8, 24), main=(255, 140, 50), accent=(255, 60, 110)),
    "lava":        dict(bg=(20, 4, 0), main=(255, 80, 0), accent=(255, 210, 0)),
    "fire":        dict(bg=(16, 0, 0), main=(255, 40, 0), accent=(255, 230, 80)),
    "gold":        dict(bg=(14, 10, 4), main=(255, 190, 50), accent=(255, 245, 200)),
    "copper":      dict(bg=(20, 10, 6), main=(220, 130, 70), accent=(255, 220, 170)),
    "crimson":     dict(bg=(16, 6, 8), main=(255, 45, 75), accent=(255, 205, 200)),
    "blood":       dict(bg=(10, 0, 0), main=(200, 0, 20), accent=(255, 120, 120)),
    # pink / purple
    "rose":        dict(bg=(24, 4, 14), main=(255, 90, 150), accent=(255, 200, 220)),
    "candy":       dict(bg=(20, 10, 30), main=(255, 120, 220), accent=(120, 255, 240)),
    "lavender":    dict(bg=(14, 10, 28), main=(190, 160, 255), accent=(255, 210, 255)),
    "ultraviolet": dict(bg=(10, 6, 34), main=(170, 90, 255), accent=(255, 80, 200)),
    # neon / retro
    "neon":        dict(bg=(18, 10, 42), main=(255, 62, 201), accent=(0, 229, 255)),
    "cyber":       dict(bg=(6, 0, 20), main=(0, 255, 200), accent=(255, 0, 160)),
    "retro":       dict(bg=(24, 10, 40), main=(255, 60, 160), accent=(255, 220, 0)),
    "vapor":       dict(bg=(30, 10, 50), main=(255, 120, 200), accent=(110, 200, 255)),
}
THEME_FA = {
    "white": "سفید کلاسیک (مثل مرجع)", "mono": "سفید روی مشکی با تاکید قرمز", "gray": "خاکستری",
    "steel": "فولادی", "midnight": "نیمه‌شب", "sand": "شنی", "light": "زمینه روشن، میله تیره",
    "paper": "کاغذی", "ice": "یخی", "sky": "آسمانی", "ocean": "اقیانوس", "aqua": "فیروزه‌ای",
    "royal": "آبی سلطنتی", "mint": "نعنایی", "emerald": "زمردی", "forest": "جنگلی", "toxic": "سبز سمی",
    "acid": "لیمویی تند", "matrix": "ماتریکس", "sunset": "غروب", "lava": "گدازه", "fire": "آتش",
    "gold": "طلایی", "copper": "مسی", "crimson": "قرمز یاقوتی", "blood": "خونی", "rose": "رز",
    "candy": "آبنباتی", "lavender": "اسطوخودوس", "ultraviolet": "فرابنفش", "neon": "نئون",
    "cyber": "سایبر", "retro": "رترو", "vapor": "ویپورویو",
}
STYLE_FA = {
    "fence": "نرده‌ای کلاسیک: میله‌های نازک (بم چپ، زیر راست) - مثل مرجع",
    "neon": "میله‌های درشت گرد با گرادیان و نشانگر قله",
    "rounded": "میله‌های گرد ساده",
    "formation": "میله‌های گرد که از وسط به بالا و پایین می‌روند",
    "pills": "چند قرص بزرگ",
    "led": "بلوک‌های LED مثل ولوم ضبط",
    "dots": "نقطه‌چین (ماتریس نقطه‌ای)",
    "rainbow": "میله‌های رنگین‌کمانی",
    "radial": "میله‌های دور دایره (اندازه‌ی مربعی بده)",
    "siri": "خطوط جاری و رنگی مثل سیری",
    "area": "منحنی نرم و پر شده",
    "bars": "کل موج صدا با خط پخش متحرک",
    "scroll": "میله‌هایی که از کنار یک خط رد می‌شوند",
    "scope": "اسیلوسکوپ (شکل واقعی موج)",
}
COLOR_MODES = ("solid", "gradient", "freq", "rainbow")
SOLID_IF_LIT = [0] + [255] * 255                            # alpha lookup: any lit pixel is opaque
# what the "fence"-engine styles (spectrum bars) look like when config.json says null
VIS_DEFAULTS = {
    "fence": {"count": 110, "width": 0.7, "rounded": False, "mirror": False, "segments": 0, "segment_gap": 0.25,
              "dots": False, "show_unlit": True, "color_mode": "solid", "baseline": False, "caps": False,
              "cap_height": 0.025, "cap_hold": 0.12, "cap_fall": 0.7, "min_height": 0.012},
    "radial": {"count": 72, "inner": 0.30, "length": 0.62, "width": 0.6, "rounded": True, "mirror": True,
               "spin": 0.0, "color_mode": "gradient", "ring": True, "min_height": 0.03},
    "siri":   {"layers": 4, "amplitude": 0.85, "thickness": 0.0, "speed": 1.0, "waves": 2.0, "sharpness": 1.5,
               "color_mode": "gradient"},
    "area":   {"count": 64, "mirror": False, "fill": True, "outline": True, "outline_width": 2.5,
               "color_mode": "gradient", "baseline": False},
}
AN_DEFAULTS = {"scale": "log", "min_freq": 40, "max_freq": 7000, "tilt": 3.0, "floor_db": -50, "gain": 1.0,
               "attack_ms": 40, "release_ms": 160, "fft_size": None, "precision": "auto", "balance": 0.0,
               "dynamics": 0.4, "punch": 0.3, "smooth_bands": 0.15}
# precision tiers: (sample rate, window, zero-padding factor, bass window, bass up to Hz).  "high"/"ultra" need numpy.
TIERS = {"fast": (16000, 1024, 1, 0, 0), "high": (32000, 2048, 2, 4096, 250), "ultra": (44100, 2048, 2, 8192, 300)}
TIER = TIERS["fast"]
AN_KEYS = tuple(AN_DEFAULTS)
# looks = engine + preset values (the user's config.json values still win)
PRESETS = {
    "fence":     {"an": {"scale": "linear", "min_freq": 0, "max_freq": 6000, "tilt": 0.0, "floor_db": -60,
                         "attack_ms": 30, "release_ms": 130}},
    "neon":      {"vis": {"count": 32, "width": 0.7, "rounded": True, "color_mode": "gradient",
                          "baseline": True, "caps": True}},
    "rounded":   {"vis": {"count": 48, "width": 0.6, "rounded": True}},
    "formation": {"vis": {"count": 40, "width": 0.55, "rounded": True, "mirror": True, "min_height": 0.04,
                          "color_mode": "gradient"}},
    "pills":     {"vis": {"count": 20, "width": 0.7, "rounded": True, "mirror": True, "min_height": 0.10},
                  "an": {"floor_db": -45}},
    "led":       {"vis": {"count": 28, "width": 0.78, "segments": 14, "segment_gap": 0.28,
                          "color_mode": "gradient", "caps": True}},
    "dots":      {"vis": {"count": 26, "width": 0.9, "segments": 7, "segment_gap": 0.2, "dots": True,
                          "rounded": True, "mirror": True}},
    "rainbow":   {"vis": {"count": 64, "width": 0.6, "rounded": True, "color_mode": "rainbow"}},
}
ENGINE = {"fence": "fence", "neon": "fence", "rounded": "fence", "formation": "fence", "pills": "fence",
          "led": "fence", "dots": "fence", "rainbow": "fence", "radial": "radial", "siri": "siri",
          "area": "area", "bars": "bars", "scroll": "scroll", "scope": "scope"}
STYLES = tuple(ENGINE)
NULLABLE = ("fence", "radial", "siri", "area")          # config sections whose values are null = style default

DEFAULT_CONFIG = {
    "config_version": CONFIG_VERSION,
    "style": "fence",
    "theme": "white",
    "format": "both",
    "guide": True,
    "transparent": "both",
    "size": "720x180",
    "fps": 25,
    "seconds": 0,
    "start": 0,
    "loop": 0,
    "smooth": 2,
    "max_frames": 20000,
    "colors": {"bg": None, "bg2": None, "main": None, "accent": None, "dim": None, "glow": None, "text": None},
    "custom_themes": {"my-theme": {"bg": "#101820", "main": "#fee715", "accent": "#ffffff"}},
    "layout": {"margin": 0.03, "height": 0.88},
    "analysis": {k: None for k in AN_KEYS},
    "fence": {k: None for k in VIS_DEFAULTS["fence"]},
    "radial": {k: None for k in VIS_DEFAULTS["radial"]},
    "siri": {k: None for k in VIS_DEFAULTS["siri"]},
    "area": {k: None for k in VIS_DEFAULTS["area"]},
    "bars": {"count": 0, "width": 0.62, "rounded": True, "mirror": True, "min_height": 0.03,
             "gamma": 0.8, "gain": 1.0, "gradient": False, "show_unplayed": True,
             "playhead": True, "playhead_width": 2},
    "scroll": {"bars_visible": 60, "bars_per_second": 15, "width": 0.62, "rounded": True, "mirror": True,
               "min_height": 0.03, "gamma": 0.8, "gain": 1.0, "gradient": False, "show_unplayed": True,
               "now_position": 0.5, "playhead": True, "playhead_width": 2},
    "scope": {"window_ms": 45, "line_width": 0, "glow": True, "glow_size": 3.2, "core": True,
              "baseline": True, "trigger": True, "gain": 1.0},
    "mov": {"codec": "qtrle", "audio": "solid", "repeat": 1},
    "progress_bar": {"enabled": False, "position": "bottom", "height": 0.025, "color": None},
    "text": {"enabled": False, "content": "{name}  {time} / {total}", "position": "top-left",
             "size": 0.11, "font": None, "color": None},
    "output": {"name": "{name}_{style}", "skip_existing": False},
}

# (min, max) for the numbers of the plain sections
NUMS = {
    "fps": (2, 60), "seconds": (0, 36000), "start": (0, 360000), "loop": (0, 65535), "smooth": (1, 3),
    "max_frames": (10, 10 ** 9),
    "layout.margin": (0, 0.3), "layout.height": (0.1, 1),
    "bars.count": (0, 400), "bars.width": (0.05, 1), "bars.min_height": (0, 0.5), "bars.gamma": (0.1, 3),
    "bars.gain": (0.1, 10), "bars.playhead_width": (0, 30),
    "scroll.bars_visible": (8, 400), "scroll.bars_per_second": (2, 60), "scroll.width": (0.05, 1),
    "scroll.min_height": (0, 0.5), "scroll.gamma": (0.1, 3), "scroll.gain": (0.1, 10),
    "scroll.now_position": (0, 1), "scroll.playhead_width": (0, 30),
    "scope.window_ms": (5, 500), "scope.line_width": (0, 40), "scope.glow_size": (1, 10), "scope.gain": (0.1, 10),
    "progress_bar.height": (0.005, 0.3), "text.size": (0.03, 0.5), "mov.repeat": (1, 50),
}
INTS = {"loop", "smooth", "max_frames", "bars.count", "scroll.bars_visible", "mov.repeat"}
BOOLS = ("guide",
         "bars.rounded", "bars.mirror", "bars.gradient", "bars.show_unplayed", "bars.playhead",
         "scroll.rounded", "scroll.mirror", "scroll.gradient", "scroll.show_unplayed", "scroll.playhead",
         "scope.glow", "scope.core", "scope.baseline", "scope.trigger",
         "progress_bar.enabled", "text.enabled", "output.skip_existing")
TEXT_POS = ("top-left", "top", "top-right", "bottom-left", "bottom", "bottom-right", "center")
# rules for the "null = style default" sections, checked on the final (effective) values
VSPEC = {
    "fence": {"count": ("int", 4, 300), "width": ("num", 0.05, 1), "rounded": "bool", "mirror": "bool",
              "segments": ("int", 0, 60), "segment_gap": ("num", 0, 0.9), "dots": "bool", "show_unlit": "bool",
              "color_mode": ("choice", COLOR_MODES), "baseline": "bool", "caps": "bool",
              "cap_height": ("num", 0, 0.2), "cap_hold": ("num", 0, 5), "cap_fall": ("num", 0.05, 10),
              "min_height": ("num", 0, 0.3)},
    "radial": {"count": ("int", 8, 300), "inner": ("num", 0.05, 0.9), "length": ("num", 0.05, 0.95),
               "width": ("num", 0.05, 1), "rounded": "bool", "mirror": "bool", "spin": ("num", -360, 360),
               "color_mode": ("choice", COLOR_MODES), "ring": "bool", "min_height": ("num", 0, 0.5)},
    "siri": {"layers": ("int", 1, 8), "amplitude": ("num", 0.05, 1), "thickness": ("num", 0, 40),
             "speed": ("num", 0, 10), "waves": ("num", 0.5, 10), "sharpness": ("num", 0.5, 6),
             "color_mode": ("choice", ("solid", "gradient"))},
    "area": {"count": ("int", 8, 300), "mirror": "bool", "fill": "bool", "outline": "bool",
             "outline_width": ("num", 0, 20), "color_mode": ("choice", COLOR_MODES), "baseline": "bool"},
}
ASPEC = {"scale": ("choice", ("linear", "log")), "min_freq": ("num", 0, 4000), "max_freq": ("num", 200, 20000),
         "tilt": ("num", -12, 12), "floor_db": ("num", -90, -10), "gain": ("num", 0.1, 10),
         "attack_ms": ("num", 1, 2000), "release_ms": ("num", 1, 5000),
         "fft_size": ("choice", (None, 256, 512, 1024, 2048, 4096, 8192)),
         "precision": ("choice", ("auto", "fast", "high", "ultra")), "balance": ("num", 0, 1),
         "dynamics": ("num", 0, 1), "punch": ("num", 0, 1), "smooth_bands": ("num", 0, 1)}

OPTIONS_TEXT = """\
WAVEFORM GIF - every setting of config.json
============================================
Priority: command line (--style, --set ...)  >  config.json  >  built-in defaults.
Colours can be written "#ff8800", "ff8800" or [255, 136, 0].
null = "not set": the style uses its own built-in value (run  python waveform_gif.py --list  to see them).
You can delete any setting you don't care about - missing ones fall back to the default.
After an update of the script an old config.json is saved as config_old.json and a fresh one is written.

GENERAL
  style          one or more of: fence neon rounded formation pills led dots rainbow radial siri area bars scroll scope
                 | all        (several: ["fence", "radial"]  or  "fence,radial")
  theme          one theme, several ("neon,ice,gold"), "all" or "random".  About 35 themes: white mono gray steel midnight
                 sand light paper ice sky ocean aqua royal mint emerald forest toxic acid matrix sunset lava fire gold
                 copper crimson blood rose candy lavender ultraviolet neon cyber retro vapor | names from custom_themes.
                 With several themes the theme name is added to the file names.  Pictures: راهنما/رنگ_ها.png
  format         "both" (default: GIF and MOV)  |  "gif"  |  "mov"     (or a list ["gif", "mov"])
  guide          true = on the first run make the folder راهنما with example pictures of all themes and styles
  transparent    "both" (default) = two files per style: NAME_style.gif with a background (opens anywhere)
                 and NAME_style_transparent.gif with NO background (to put over your own video)
                 true  = only the transparent one  |  false = only the one with a background
                 The background colour is the theme's "bg" (+ "bg2" gradient).
                 Careful: white bars on a transparent file look invisible on a white page or gallery -
                 that is why the version with a background is made as well.
  size           "WIDTHxHEIGHT"  e.g. "720x180", "640x240", "500x500" (radial wants a square)
  fps            frames per second, 2-60  (25 smooth, 15 small file).  GIF frames last 1/100 s steps.
  seconds        how many seconds of the file to use.  0 = the whole file (default).
                 Long files make big files (about 1 MB per 15 s for GIF); a 10 minute song takes a while on a phone.
  start          second of the file where it starts
  loop           (GIF) 0 = repeat forever, N = repeat N times
  smooth         anti-aliasing 1-3  (2 = nice edges, 1 = faster but jagged)
  max_frames     safety stop for very long files, default 20000 frames = 13 minutes at 25 fps
                 (command line --force switches it off)

COLORS  (null = taken from the theme)
  bg             background colour (only when transparent is false)
  bg2            2nd background colour -> background fades from bg (top) to bg2 (bottom)
  main           main colour
  accent         highlight colour / top of gradients.  If you set "main" but not "accent",
                 the accent becomes a lighter "main".
  dim            colour of not-played-yet bars, unlit LED blocks, baselines
  glow           halo colour of the scope line
  text           colour of the text label

CUSTOM_THEMES
  Your own themes, each needs "bg", "main", "accent":
    "custom_themes": {"blood": {"bg": "#100000", "main": "#ff0000", "accent": "#ffffff"}}
  then "theme": "blood".

LAYOUT
  margin         empty space left and right, fraction of the width (0-0.3)
  height         how much of the height the picture may use (0.1-1)

ANALYSIS  (all styles that react to the frequencies: fence neon rounded formation pills led dots rainbow radial area;
           siri uses gain / floor_db / attack_ms / release_ms)
  scale          "linear" (every bar the same number of Hz - the classic spectrum, bass fills the left)
                 or "log" (musical: bass gets more room)
  smooth_bands   0-1: blends every bar a little with its neighbours (default 0.15)
  min_freq, max_freq   lowest / highest sound frequency drawn (Hz).  Lower max_freq = zoom into the bass and voice
  tilt           boosts treble so it is not always smaller than bass (dB per octave, 0 = none)
  floor_db       quietest level drawn (-60 = even faint sounds move the bars, -30 = only loud sounds)
  gain           makes everything taller (1 = normal)
  attack_ms      how fast bars rise (smaller = snappier)
  release_ms     how fast bars fall (bigger = smoother)
  fft_size       null = automatic from "precision".  Or the analysis window 256 ... 8192 (bigger = finer bass detail
                 but blurrier in time)
  precision      "auto" (default) | "fast" | "high" | "ultra".  high / ultra analyse the sound at 32 / 44.1 kHz with
                 zero-padded, multi-resolution FFTs (a long window for the bass, a short one for the rest) - much
                 finer bass bars and sharper beats.  They need numpy:  pkg install python-numpy
                 "auto" = high when numpy is installed, else fast.
  dynamics       0-1: 0 = one fixed loudness reference for the whole file, 1 = follows the loudness of the last/next
                 seconds, so quiet parts are drawn tall and clear too (default 0.4)
  punch          0-1: extra kick for sudden rises (drum hits), default 0.3
  balance        0-1: 0 = natural, 1 = every band moves equally (quiet treble bands are lifted), default 0

FENCE  (fence neon rounded formation pills led dots rainbow - bars standing on a line)
  count          number of bars
  width          bar thickness, 0.05-1 of the space each bar gets (the gap is the rest)
  rounded        round ends
  mirror         true = grows up AND down from the middle line
  segments       0 = solid bars, 8-16 = LED blocks
  segment_gap    gap between LED blocks (fraction of a block)
  dots           LED blocks become round dots
  show_unlit     draw switched-off LED blocks in the "dim" colour
  color_mode     "solid" (main) | "gradient" (main at the bottom -> accent at the top)
                 | "freq" (main on the left -> accent on the right) | "rainbow" (all hues left to right)
  baseline       line under the bars
  caps           little peak markers that float down slowly
  cap_height     thickness of a cap, fraction of the picture height
  cap_hold       seconds a cap stays at its peak before falling
  cap_fall       how fast a cap falls (picture heights per second)
  min_height     shortest bar (silence), fraction of the picture height

RADIAL  (style "radial" - bars around a circle; use a square size like "500x500")
  count          number of bars around the circle
  inner          radius of the empty middle, fraction of the available radius
  length         longest bar length, fraction of the available radius
  width          bar thickness, 0.05-1 of its slot
  rounded        round bar tips
  mirror         true = left and right half are mirror images (bass at the top)
  spin           rotation in degrees per second (0 = still, negative = other way)
  color_mode     solid | gradient (by loudness) | freq | rainbow (by angle)
  ring           thin circle at the inner radius
  min_height     shortest bar, fraction of "length"

SIRI  (style "siri" - flowing ribbon lines)
  layers         number of lines (1-8)
  amplitude      how tall the waves get (0.05-1)
  thickness      line thickness in pixels, 0 = automatic
  speed          how fast the waves flow (0 = still)
  waves          how many wave cycles across the picture
  sharpness      how pointy the ribbon is in the middle (bigger = thinner ends)
  color_mode     solid | gradient (first line = main, last = accent)

AREA  (style "area" - smooth filled spectrum curve)
  count          number of frequency points (the curve is smoothed between them)
  mirror         true = symmetrical around the middle
  fill, outline  fill under the curve / line on the curve
  outline_width  line thickness in pixels
  color_mode     solid | gradient | freq | rainbow
  baseline       line under the curve

BARS  (style "bars" - whole waveform + moving playhead)
  count (0 = auto), width, rounded, mirror (false = stand on a line), min_height, gamma (below 1 = quiet parts
  taller), gain, gradient, show_unplayed, playhead, playhead_width (px)

SCROLL  (style "scroll" - bars scroll past a fixed line)
  bars_visible, bars_per_second, now_position (0 = left edge, 0.5 = middle, 1 = right edge),
  and: width, rounded, mirror, min_height, gamma, gain, gradient, show_unplayed, playhead, playhead_width

SCOPE  (style "scope" - oscilloscope line)
  window_ms (smaller = zoomed in), line_width (px, 0 = auto), glow, glow_size, core, baseline,
  trigger (steady picture), gain

MOV  (format "mov")
  codec          the transparent MOV: "qtrle" = QuickTime Animation with alpha (default, medium size)
                 | "prores" = ProRes 4444 with alpha (best for pro editors, BIG file: ~1 MB per second)
                 | "png" = PNG-in-MOV with alpha (tiny file)
                 The MOV with a background is always a normal H.264 video.
  audio          "solid" (default) = the sound of your file is put into the MOV that has a background, so you can
                 watch and hear the result;  true = into every MOV;  false = never
  repeat         1 = once.  3 = the whole clip (picture and sound) three times in a row

PROGRESS_BAR  (thin time line on any style)
  enabled, position ("bottom" | "top"), height (fraction of the picture height), color (null = accent)

TEXT  (label on the picture)
  enabled        true / false
  content        any text. {name} = file name, {time} = time inside the clip, {total} = length of the clip
  position       top-left | top | top-right | bottom-left | bottom | bottom-right | center
  size           letter height as a fraction of the picture height
  font           path to a .ttf file (null = ~/font.ttf if it exists, else a system font)
  color          null = the "text" colour
  Note: Persian/Arabic letters need a font that has them AND a Pillow built with raqm; otherwise they come
  out disconnected. English/numbers always work.

OUTPUT
  name           file name pattern, {name} {style} {theme}  ->  "{name}_{style}" gives song_fence.gif
  skip_existing  true = don't redo files that already exist
"""


# ---------------- small helpers ----------------
def movies_dir():
    """Phone's Movies folder as seen from Termux (needs `termux-setup-storage` once)."""
    for p in (os.path.join(HOME, "storage", "movies"), "/storage/emulated/0/Movies", "/sdcard/Movies"):
        if os.path.isdir(p):
            return p
    return os.path.join(HOME, "Movies")          # not on a phone (PC): ~/Movies


def setup_folders(a):
    base = os.environ.get("WAVEFORM_BASE") or os.path.join(movies_dir(), FOLDER_NAME)
    inp = a.input or os.path.join(base, "input")
    out = a.output or os.path.join(base, "output")
    try:
        os.makedirs(base, exist_ok=True)
        os.makedirs(inp, exist_ok=True)
        os.makedirs(out, exist_ok=True)
    except OSError as e:
        raise SystemExit(
            f"Cannot create the folders\n  ({e})\n"
            "In Termux run:  termux-setup-storage   -> allow the permission -> run this script again.")
    return base, inp, out


def media_scan(path):
    """Ask Android to show the new file in Gallery / Files right away (silently ignored if it can't)."""
    try:
        if shutil.which("termux-media-scan"):
            subprocess.run(["termux-media-scan", path], stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=30)
        elif shutil.which("am"):
            subprocess.run(["am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
                            "-d", "file://" + path], stdout=subprocess.DEVNULL,
                           stderr=subprocess.DEVNULL, timeout=30)
    except Exception:
        pass


def clean_stem(name):
    stem = os.path.splitext(os.path.basename(name))[0]
    return re.sub(r"[^\w\-]+", "_", stem).strip("_")[:50] or "audio"


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def clamp(v, lo=0.0, hi=1.0):
    return lo if v < lo else hi if v > hi else v


def hue_color(t):
    """Rainbow colour for t in 0..1 (red -> violet)."""
    r, g, b = colorsys.hsv_to_rgb(clamp(t) * 0.83, 1.0, 1.0)
    return int(round(r * 255)), int(round(g * 255)), int(round(b * 255))


def fmt_time(sec):
    s = int(sec)
    return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


# ---------------- config ----------------
def bad(msg):
    raise SystemExit(f"config problem: {msg}\n(fix config.json, or run with --reset-config to get a fresh one)")


def parse_color(v, key="colour"):
    if isinstance(v, str):
        s = v.strip().lstrip("#")
        if re.fullmatch(r"[0-9a-fA-F]{6}", s):
            return tuple(int(s[i:i + 2], 16) for i in (0, 2, 4))
    elif isinstance(v, (list, tuple)) and len(v) == 3 and all(
            isinstance(x, int) and not isinstance(x, bool) and 0 <= x <= 255 for x in v):
        return tuple(v)
    bad(f"{key}: {v!r} is not a colour - write it like \"#ff8800\", \"ff8800\" or [255, 136, 0]")


def _get(d, path):
    for p in path.split("."):
        d = d[p]
    return d


def _put(d, path, v):
    parts = path.split(".")
    for p in parts[:-1]:
        d = d[p]
    d[parts[-1]] = v


def _merge(dst, src):
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict) and k != "custom_themes":
            _merge(dst[k], v)
        else:
            dst[k] = v
    return dst


def _unknown(user, default, prefix=""):
    for k, v in user.items():
        if str(k).startswith("_"):
            continue
        if k not in default:
            print(f"note: unknown option {prefix}{k!r} in config.json (ignored)")
        elif isinstance(v, dict) and isinstance(default[k], dict) and k != "custom_themes":
            _unknown(v, default[k], prefix + k + ".")


def write_help(folder):
    try:
        with open(os.path.join(folder, "config_help.txt"), "w", encoding="utf-8") as fh:
            fh.write(OPTIONS_TEXT)
    except OSError:
        pass


def write_default_config(path):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(DEFAULT_CONFIG, fh, ensure_ascii=False, indent=2)
    write_help(os.path.dirname(path))


def load_config(base, path=None, reset=False):
    explicit = bool(path)
    path = path or os.path.join(base, "config.json")
    folder = os.path.dirname(os.path.abspath(path))
    if reset and os.path.exists(path):
        try:
            shutil.copy2(path, path + ".bak")
        except OSError:
            pass
        os.remove(path)
        print(f"old config saved as {path}.bak")
    cfg = copy.deepcopy(DEFAULT_CONFIG)
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as fh:
                user = json.load(fh)
            if not isinstance(user, dict):
                raise ValueError("the file must contain one { ... } object")
        except Exception as e:
            raise SystemExit(f"cannot read {path}: {e}\n(fix the JSON, or run with --reset-config for a fresh one)")
        if not explicit and user.get("config_version") != CONFIG_VERSION:
            old = os.path.join(folder, "config_old.json")
            try:
                shutil.copy2(path, old)
            except OSError:
                pass
            write_default_config(path)
            print(f"config.json was from an older version: saved as {old} and wrote a new one\n  {path}")
            return cfg
        _unknown(user, DEFAULT_CONFIG)
        if "custom_themes" in user:                       # your list replaces the example one
            cfg["custom_themes"] = user["custom_themes"] if isinstance(user["custom_themes"], dict) else {}
        _merge(cfg, {k: v for k, v in user.items() if k != "custom_themes"})
        if not os.path.exists(os.path.join(folder, "config_help.txt")):
            write_help(folder)
    elif explicit:
        raise SystemExit(f"config file not found: {path}")
    else:
        write_default_config(path)
        print(f"created {path}\n  (edit it to change colours, styles, sizes ... - see config_help.txt next to it)")
    return cfg


STRINGY = ("theme", "style", "size", "format", "text.content", "text.font", "text.color", "progress_bar.color",
           "output.name", "mov.codec", "text.position", "progress_bar.position")


def apply_cli(cfg, a):
    if a.style:
        cfg["style"] = a.style
    if a.theme:
        cfg["theme"] = a.theme
    if a.format:
        cfg["format"] = a.format
    if a.solid:
        cfg["transparent"] = False
    if a.transparent:
        cfg["transparent"] = True
    if a.size:
        cfg["size"] = a.size
    if a.fps is not None:
        cfg["fps"] = a.fps
    if a.seconds is not None:
        cfg["seconds"] = a.seconds
    if a.start is not None:
        cfg["start"] = a.start
    if a.color:
        cfg["colors"]["main"] = a.color
    if a.accent:
        cfg["colors"]["accent"] = a.accent
    if a.bg:
        cfg["colors"]["bg"] = a.bg
    if a.bars is not None:
        for sec in ("fence", "radial", "area", "bars"):
            cfg[sec]["count"] = a.bars
        cfg["scroll"]["bars_visible"] = a.bars
    if a.force:
        cfg["max_frames"] = 10 ** 9
    for item in a.set or []:
        if "=" not in item:
            raise SystemExit(f"--set needs key=value, for example --set fence.count=80   (got {item!r})")
        key, val = item.split("=", 1)
        key = key.strip()
        try:
            dflt = _get(DEFAULT_CONFIG, key)
        except (KeyError, TypeError):
            raise SystemExit(f"--set: unknown option {key!r}   (python waveform_gif.py --list shows them all)")
        if isinstance(dflt, dict):
            raise SystemExit(f"--set: {key!r} is a group - set one of its options, e.g. {key}.<option>=...")
        low = val.strip().lower()
        if key == "transparent" and low == "both":
            val = "both"
        elif low == "null":
            val = None
        elif low in ("true", "false"):
            val = (low == "true")
        elif isinstance(dflt, (bool, int, float)) or (dflt is None and not key.startswith("colors.")
                                                       and key not in STRINGY):
            try:
                val = json.loads(val)
            except ValueError:
                if isinstance(dflt, (bool, int, float)):
                    raise SystemExit(f"--set {key}: {val!r} is not a valid value (a number or true/false)")
        _put(cfg, key, val)


def style_list(v):
    items = v if isinstance(v, list) else [x for x in str(v).replace(" ", "").split(",") if x]
    out = []
    for s in items:
        s = str(s).strip().lower()
        if s == "all":
            out.extend(x for x in STYLES if x not in out)
        elif s in STYLES:
            if s not in out:
                out.append(s)
        else:
            bad(f"style {s!r} is not one of: {', '.join(STYLES)}, all")
    if not out:
        bad("style is empty")
    return out


def format_list(v):
    items = v if isinstance(v, list) else [x for x in str(v).replace(" ", "").split(",") if x]
    out = []
    for s in items:
        s = str(s).strip().lower()
        for f in (["gif", "mov"] if s == "both" else [s]):
            if f not in ("gif", "mov"):
                bad(f"format {s!r} is not one of: gif, mov, both")
            if f not in out:
                out.append(f)
    if not out:
        bad("format is empty")
    return out


def parse_size(s):
    m = re.fullmatch(r"(\d{2,4})\s*[xX*\u00d7]\s*(\d{2,4})", str(s).strip())
    if not m:
        bad(f"size {s!r} is not valid - use WIDTHxHEIGHT, for example 720x180")
    w, h = int(m.group(1)), int(m.group(2))
    w, h = max(120, min(1920, w)), max(60, min(1920, h))
    return w - w % 2, h - h % 2


def all_themes(cfg):
    t = {k: dict(v) for k, v in THEMES.items()}
    ct = cfg.get("custom_themes") or {}
    for name, d in ct.items():
        if name in ("random", "all"):
            bad(f"custom_themes: {name!r} can't be used as a theme name")
        if not isinstance(d, dict) or not all(k in d for k in ("bg", "main", "accent")):
            bad(f"custom_themes.{name} needs \"bg\", \"main\" and \"accent\"")
        t[name] = {k: parse_color(d[k], f"custom_themes.{name}.{k}") for k in ("bg", "main", "accent")}
    return t


def theme_list(v, themes):
    items = v if isinstance(v, list) else [x for x in str(v).replace(" ", "").split(",") if x]
    out = []
    for t in items:
        t = str(t)
        name = t if (t in themes or t == "random") else t.lower()
        if name == "all":
            out.extend(x for x in themes if x not in out)
        elif name == "random" or name in themes:
            if name not in out:
                out.append(name)
        else:
            bad(f"theme {t!r} is not one of: {', '.join(themes)}, random, all")
    if not out:
        bad("theme is empty")
    return out


def have_numpy():
    try:
        import numpy  # noqa: F401
        return True
    except ImportError:
        return False


def set_precision(cfg):
    """Pick the analysis quality (and the sample rate the audio is decoded to)."""
    global SR, TIER
    want = cfg["analysis"].get("precision") or "auto"
    ok = have_numpy()
    if want == "auto":
        want = "high" if ok else "fast"
        if not ok:
            print("tip: pkg install python-numpy  ->  much more precise (and faster) sound analysis")
    elif want != "fast" and not ok:
        print("note: precision %r needs numpy (pkg install python-numpy) - using \"fast\"" % want)
        want = "fast"
    TIER = TIERS[want]
    SR = TIER[0]
    return want


def style_params(cfg, style):
    """(visual options, analysis options) of one style: built-in defaults < preset < your config.json."""
    eng = ENGINE[style]
    if eng not in NULLABLE:
        return dict(cfg[eng]), {}
    vis = dict(VIS_DEFAULTS[eng])
    an = dict(AN_DEFAULTS)
    pre = PRESETS.get(style, {})
    vis.update(pre.get("vis", {}))
    an.update(pre.get("an", {}))
    for k, v in cfg[eng].items():
        if v is not None and k in vis:
            vis[k] = v
    for k, v in cfg["analysis"].items():
        if v is not None and k in an:
            an[k] = v
    an["_tier"] = TIER                                      # (hashable) what the analysis will use
    return vis, an


def check_spec(vals, spec, label):
    for key, rule in spec.items():
        v = vals[key]
        if rule == "bool":
            if not isinstance(v, bool):
                bad(f"{label}{key} must be true or false (it is {v!r})")
        elif rule[0] == "choice":
            if v not in rule[1]:
                bad(f"{label}{key} must be one of {', '.join(str(x) for x in rule[1])} (it is {v!r})")
        else:
            kind, lo, hi = rule
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not (lo <= v <= hi):
                bad(f"{label}{key} must be a number between {lo:g} and {hi:g} (it is {v!r})")
            if kind == "int" and float(v) != int(v):
                bad(f"{label}{key} must be a whole number (it is {v!r})")
            if kind == "int":
                vals[key] = int(v)


def validate_config(cfg):
    for path, (lo, hi) in NUMS.items():
        v = _get(cfg, path)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not (lo <= v <= hi):
            bad(f"{path} must be a number between {lo:g} and {hi:g} (it is {v!r})")
        if path in INTS:
            _put(cfg, path, int(round(v)))
    for path in BOOLS:
        if not isinstance(_get(cfg, path), bool):
            bad(f"{path} must be true or false (it is {_get(cfg, path)!r})")
    if cfg["transparent"] not in (True, False, "both"):
        bad("transparent must be true, false or \"both\" (it is %r)" % (cfg["transparent"],))
    if cfg["mov"]["audio"] not in (True, False, "solid"):
        bad("mov.audio must be true, false or \"solid\" (it is %r)" % (cfg["mov"]["audio"],))
    if cfg["mov"]["codec"] not in ("prores", "qtrle", "png"):
        bad("mov.codec must be \"prores\", \"qtrle\" or \"png\"")
    if cfg["progress_bar"]["position"] not in ("bottom", "top"):
        bad("progress_bar.position must be \"bottom\" or \"top\"")
    if cfg["text"]["position"] not in TEXT_POS:
        bad("text.position must be one of: " + ", ".join(TEXT_POS))
    parse_size(cfg["size"])
    cfg["_styles"] = style_list(cfg["style"])
    cfg["_formats"] = format_list(cfg["format"])
    themes = all_themes(cfg)
    cfg["_themes"] = theme_list(cfg["theme"], themes)
    for k, v in cfg["colors"].items():
        if v is not None:
            parse_color(v, f"colors.{k}")
    for path in ("progress_bar.color", "text.color"):
        if _get(cfg, path) is not None:
            parse_color(_get(cfg, path), path)
    if cfg["text"]["font"] is not None and not isinstance(cfg["text"]["font"], str):
        bad("text.font must be a file path or null")
    try:
        str(cfg["text"]["content"]).format(name="x", time="0:00", total="0:00")
    except Exception as e:
        bad(f"text.content is not valid ({e}); allowed: {{name}} {{time}} {{total}}")
    try:
        str(cfg["output"]["name"]).format(name="x", style="bars", theme="neon")
    except Exception as e:
        bad(f"output.name is not valid ({e}); allowed: {{name}} {{style}} {{theme}}")
    for style in cfg["_styles"]:                            # the "null = style default" sections
        eng = ENGINE[style]
        if eng in NULLABLE:
            vis, an = style_params(cfg, style)
            check_spec(vis, VSPEC[eng], eng + ".")
            check_spec(an, ASPEC, "analysis.")
            if an["min_freq"] >= an["max_freq"]:
                bad("analysis.min_freq must be lower than analysis.max_freq")


def resolve_theme(cfg, themes, name):
    """Colours for ONE output: theme + the overrides from "colors"."""
    user = {k: parse_color(v, f"colors.{k}") for k, v in cfg["colors"].items() if v is not None}
    th = dict(themes[name])
    th.update({k: user[k] for k in ("bg", "main", "accent") if k in user})
    if "main" in user and "accent" not in user:
        th["accent"] = mix(user["main"], (255, 255, 255), 0.6)
    th["bg2"] = user.get("bg2")
    th["dim"] = user.get("dim") or mix(th["bg"], th["main"], 0.30)
    th["glow"] = user.get("glow") or mix(th["bg"], th["main"], 0.35)
    th["text"] = user.get("text") or th["main"]
    pc = cfg["progress_bar"]["color"]
    th["prog"] = parse_color(pc, "progress_bar.color") if pc is not None else th["accent"]
    tc = cfg["text"]["color"]
    if tc is not None:
        th["text"] = parse_color(tc, "text.color")
    return th


def make_palette(th, Image, transparent, rainbow):
    """One fixed palette for every frame -> no colour flicker, small file."""
    bg, main = th["bg"], th["main"]
    if transparent:
        specs = [(main, th["accent"], 3), (main, th["dim"], 2), (main, th["glow"], 1),
                 (main, th["text"], 1), (main, th["prog"], 1)]
        size = 255                                          # index 255 = transparent
    else:
        specs = [(bg, main, 3), (bg, th["accent"], 2), (bg, th["dim"], 1.5), (main, th["accent"], 3),
                 (bg, th["bg2"] or bg, 1), (bg, th["glow"], 1), (bg, th["text"], 1), (bg, th["prog"], 1)]
        size = 256
    extra = [hue_color(i / 71.0) for i in range(72)] if rainbow else []
    budget = size - len(extra)
    total = float(sum(w for _, _, w in specs))
    cols = []
    for a, b, w in specs:
        n = max(2, int(budget * w / total))
        cols.extend(mix(a, b, i / (n - 1.0)) for i in range(n))
    cols = (cols[:budget] + extra)[:size]
    pad = main if transparent else bg
    flat = [v for c in cols for v in c]
    flat += list(pad) * (256 - len(cols))
    pal = Image.new("P", (1, 1))
    pal.putpalette(flat)
    return pal


# ---------------- audio ----------------
def decode_audio(path, start, seconds):
    """Any audio/video file -> mono 16 kHz signed 16-bit samples (via ffmpeg)."""
    cmd = ["ffmpeg", "-v", "error", "-nostdin"]
    if start > 0:
        cmd += ["-ss", str(start)]
    cmd += ["-i", path]
    if seconds > 0:
        cmd += ["-t", str(seconds)]
    cmd += ["-vn", "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"]
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if p.returncode != 0:
        msg = p.stderr.decode("utf-8", "replace").strip().splitlines()
        last = msg[-1] if msg else "unknown error"
        if "Error opening output files" in last or "does not contain any stream" in last:
            raise RuntimeError("this file has no audio track")
        raise RuntimeError("ffmpeg could not read it: " + last)
    raw = p.stdout[: len(p.stdout) // 2 * 2]
    s = array.array("h")
    s.frombytes(raw)
    if sys.byteorder == "big":
        s.byteswap()
    if len(s) < SR // 20:
        raise RuntimeError("no sound found in this file (or it is shorter than 0.05 s)"
                           + (" - check start" if start > 0 else ""))
    return s


def bin_peaks(s, n):
    """Loudest sample (absolute) inside each of n equal slices."""
    L = len(s)
    out = []
    for i in range(n):
        a = i * L // n
        b = max(a + 1, (i + 1) * L // n)
        ch = s[a:b]
        out.append(max(max(ch), -min(ch)) if len(ch) else 0)
    return out


def reference(peaks):
    """'Full height' level: a bit below the absolute peak, so one loud click doesn't flatten the rest."""
    v = sorted(peaks)
    r = v[min(len(v) - 1, int(len(v) * 0.98))] if v else 0
    return max(r, 200)


def make_fft(N):
    """Small pure-Python FFT (no numpy needed)."""
    bits = N.bit_length() - 1
    rev = [int(format(i, "0%db" % bits)[::-1], 2) for i in range(N)]
    tw = [cmath.exp(-2j * math.pi * k / N) for k in range(N // 2)]

    def fft(x):
        a = [x[i] for i in rev]
        size = 2
        while size <= N:
            half, step = size // 2, N // size
            for s in range(0, N, size):
                k = 0
                for j in range(s, s + half):
                    t = a[j + half] * tw[k]
                    u = a[j]
                    a[j + half] = u - t
                    a[j] = u + t
                    k += step
            size <<= 1
        return a
    return fft


def smooth_levels(rows, fps, attack_ms, release_ms):
    """Rise fast / fall slowly, per column."""
    dt = 1.0 / fps
    ca = 1 - math.exp(-dt / (attack_ms / 1000.0))
    cr = 1 - math.exp(-dt / (release_ms / 1000.0))
    prev = [0.0] * len(rows[0])
    out = []
    for row in rows:
        cur = []
        for i, t in enumerate(row):
            p = prev[i]
            p += (t - p) * (ca if t > p else cr)
            prev[i] = p
            cur.append(p)
        out.append(cur)
    return out


def band_plan(an, n, win_n, osf, bass_n, xover):
    """For every band: which FFT resolution feeds it and which bins."""
    log = an["scale"] == "log"
    fmin = max(20.0, float(an["min_freq"])) if log else float(an["min_freq"])
    fmax = min(float(an["max_freq"]), SR / 2.0 * 0.98)
    if fmin >= fmax:
        raise RuntimeError("analysis: min_freq must be lower than max_freq")
    if log:
        edges = [fmin * (fmax / fmin) ** (i / float(n)) for i in range(n + 1)]
    else:
        edges = [fmin + (fmax - fmin) * i / float(n) for i in range(n + 1)]
    plan = []                                               # (resolution, lo bin, hi bin, centre bin, tilt)
    for i in range(n):
        fc = math.sqrt(edges[i] * edges[i + 1]) if log else (edges[i] + edges[i + 1]) / 2.0
        res = 1 if (bass_n and fc < xover) else 0
        nfft = (bass_n if res else win_n) * osf
        nb, bin_hz = nfft // 2, SR / float(nfft)
        lo = max(1, min(int(edges[i] / bin_hz), nb - 2))
        hi = max(lo + 1, min(int(math.ceil(edges[i + 1] / bin_hz)), nb - 1))
        tilt = 10 ** (an["tilt"] * math.log(max(fc, 20.0) / 1000.0, 2) / 20.0)
        plan.append((res, lo, hi, fc / bin_hz, tilt))
    return plan, log


def spectra_numpy(np, samples, nframes, fps, plan, log, wins):
    """Band loudness for every frame (numpy): one FFT per frame and resolution."""
    raw = np.zeros((nframes, len(plan)))
    maxn = max(nw for nw, _ in wins)
    padded = np.concatenate([np.zeros(maxn // 2, np.float32), np.asarray(samples, dtype=np.float32),
                             np.zeros(maxn, np.float32)])
    centers = ((np.arange(nframes) + 0.5) / fps * SR).astype(np.int64)
    for r, (nw, nfft) in enumerate(wins):
        cols = [i for i, b in enumerate(plan) if b[0] == r]
        if not cols:
            continue
        win = np.hanning(nw + 1)[:nw].astype(np.float32)    # periodic Hann
        norm = (nw / 4.0) * 32768.0                         # a full-scale sine gives magnitude 1.0
        offs = np.arange(nw) + (maxn // 2 - nw // 2)
        chunk = max(16, 1500000 // nfft)
        for s0 in range(0, nframes, chunk):
            idx = centers[s0:s0 + chunk, None] + offs[None, :]
            mags = np.abs(np.fft.rfft(padded[idx] * win, n=nfft, axis=1))
            for i in cols:
                _, lo, hi, pos, tilt = plan[i]
                if hi - lo <= 1:                            # band narrower than one bin: interpolate
                    p = max(1, min(int(pos), nfft // 2 - 2))
                    fr = clamp(pos - p)
                    v = mags[:, p] * (1 - fr) + mags[:, p + 1] * fr
                elif log:
                    v = mags[:, lo:hi].max(axis=1)
                else:
                    v = mags[:, lo:hi].mean(axis=1)
                raw[s0:s0 + chunk, i] = v * tilt / norm
    return raw.tolist()


def spectra_python(samples, nframes, fps, plan, log, nw):
    """Same thing without numpy (single resolution, a small FFT written in Python)."""
    N = nw
    nb = N // 2
    win = [0.5 - 0.5 * math.cos(2 * math.pi * k / N) for k in range(N)]
    norm = (N / 4.0) * 32768.0
    fft = make_fft(N)
    L = len(samples)

    def windowed(k):
        c = int((k + 0.5) / fps * SR)
        a = c - N // 2
        if a >= 0 and a + N <= L:
            seg = samples[a:a + N]
        else:
            seg = [samples[i] if 0 <= i < L else 0 for i in range(a, a + N)]
        return [seg[i] * win[i] for i in range(N)]

    def band_values(mags):
        out = []
        for _, lo, hi, pos, tilt in plan:
            if hi - lo <= 1:
                p = max(1, min(int(pos), nb - 2))
                fr = clamp(pos - p)
                v = mags[p] * (1 - fr) + mags[p + 1] * fr
            elif log:
                v = max(mags[lo:hi])
            else:
                v = sum(mags[lo:hi]) / float(hi - lo)
            out.append(v * tilt / norm)
        return out

    raw = []
    k = 0
    while k < nframes:                                      # two real frames per complex FFT
        xa = windowed(k)
        xb = windowed(k + 1) if k + 1 < nframes else [0.0] * N
        Z = fft([complex(xa[i], xb[i]) for i in range(N)])
        ma, mb = [0.0] * nb, [0.0] * nb
        for j in range(1, nb):
            zj, zn = Z[j], Z[N - j].conjugate()
            ma[j] = abs(zj + zn) * 0.5
            mb[j] = abs(zj - zn) * 0.5
        raw.append(band_values(ma))
        if k + 1 < nframes:
            raw.append(band_values(mb))
        k += 2
    return raw


def frame_refs(rows, fps, dynamics, gref):
    """'Full height' reference for every frame: the global loudest level, blended with the loudness of the
    last/next few seconds (dynamics 0 = one fixed reference, 1 = fully adaptive, quiet parts get taller)."""
    nf = len(rows)
    if dynamics <= 0 or nf < 4:
        return [gref] * nf
    bs = max(1, int(round(fps)))                            # one-second blocks
    nblk = (nf + bs - 1) // bs
    bref = []
    for b in range(nblk):
        vals = sorted(v for row in rows[b * bs:(b + 1) * bs] for v in row)
        bref.append(vals[min(len(vals) - 1, int(len(vals) * 0.99))])
    wide = [max(bref[max(0, i - 2):i + 3]) for i in range(nblk)]
    sm = [sum(wide[max(0, i - 2):i + 3]) / len(wide[max(0, i - 2):i + 3]) for i in range(nblk)]
    out = []
    for k in range(nf):
        pos = clamp((k - bs / 2.0) / bs, 0.0, nblk - 1.0)
        i0 = int(pos)
        i1 = min(nblk - 1, i0 + 1)
        loc = sm[i0] * (1 - (pos - i0)) + sm[i1] * (pos - i0)
        loc = max(loc, 0.15 * gref)
        out.append((gref ** (1 - dynamics)) * (loc ** dynamics))
    return out


def spectrum_levels(samples, nframes, fps, an, n):
    """levels[frame][band] in 0..1: how loud every frequency band is (n bands), smoothed in time."""
    sr_, win_n, osf, bass_n, xover = an["_tier"]
    if an["fft_size"]:
        win_n = an["fft_size"]
    try:
        import numpy as np
    except ImportError:
        np = None
    if np is None:                                          # (the tier is "fast" here: no oversampling, no bass window)
        osf, bass_n = 1, 0
    plan, log = band_plan(an, n, win_n, osf, bass_n, xover)
    if np is not None:
        wins = [(win_n, win_n * osf)] + ([(bass_n, bass_n * osf)] if bass_n else [])
        raw = spectra_numpy(np, samples, nframes, fps, plan, log, wins)
    else:
        raw = spectra_python(samples, nframes, fps, plan, log, win_n)

    if an["balance"] > 0:                                   # let quiet bands (usually treble) move as much as bass
        refs = []
        for i in range(n):
            col = sorted(row[i] for row in raw)
            refs.append(max(col[int(len(col) * 0.9)], 1e-6))
        gm = math.exp(sum(math.log(r) for r in refs) / n)
        fac = [clamp((gm / r) ** an["balance"], 0.2, 5.0) for r in refs]
        raw = [[v * f for v, f in zip(row, fac)] for row in raw]
    sm = an["smooth_bands"]
    if sm > 0 and n >= 3:                                   # blend every band a little with its neighbours
        sm4 = sm * 0.25
        new = []
        for row in raw:
            pr = [row[0]] + row + [row[-1]]
            new.append([(1 - sm) * row[i] + sm4 * (pr[i] + 2 * pr[i + 1] + pr[i + 2]) for i in range(n)])
        raw = new

    allv = sorted(v for row in raw for v in row)
    gref = max(allv[min(len(allv) - 1, int(len(allv) * 0.99))] if allv else 0.0, 0.003)
    refs = frame_refs(raw, fps, an["dynamics"], gref)
    floor, gain = float(an["floor_db"]), an["gain"]
    targets = []
    for row, r in zip(raw, refs):
        targets.append([clamp(clamp((20.0 * math.log10(max(v / r, 1e-9)) - floor) / (0.0 - floor)) * gain)
                        for v in row])
    pu = an["punch"]
    if pu > 0:                                              # extra kick on sudden rises (drums, beats)
        boosted, prev = [], None
        for t in targets:
            boosted.append(t if prev is None else [min(1.0, a + pu * 1.5 * max(0.0, a - b)) for a, b in zip(t, prev)])
            prev = t
        targets = boosted
    return smooth_levels(targets, fps, an["attack_ms"], an["release_ms"])


def rms_levels(samples, nframes, fps, an):
    """One loudness value (0..1) per frame, smoothed."""
    win = int(SR * 0.05)
    L = len(samples)
    vals = []
    for k in range(nframes):
        c0 = int((k + 0.5) / fps * SR)
        a = max(0, c0 - win // 2)
        seg = samples[a:min(L, a + win)]
        vals.append(math.sqrt(sum(x * x for x in seg) / float(len(seg))) if len(seg) else 0.0)
    sv = sorted(vals)
    gref = max(sv[min(len(sv) - 1, int(len(sv) * 0.95))] if sv else 0.0, 150.0)
    refs = frame_refs([[v] for v in vals], fps, an["dynamics"], gref)
    floor = float(an["floor_db"])
    targets = [[clamp(clamp((20.0 * math.log10(max(v / r, 1e-9)) - floor) / (0.0 - floor)) * an["gain"])]
               for v, r in zip(vals, refs)]
    return [r[0] for r in smooth_levels(targets, fps, an["attack_ms"], an["release_ms"])]


def get_levels(c, n):
    key = ("spec", n, round(c["fps"], 4), c["nframes"], tuple(sorted(c["an"].items())))
    if key not in c["cache"]:
        print("    analysing the sound ...", end="", flush=True)
        c["cache"][key] = spectrum_levels(c["samples"], c["nframes"], c["fps"], c["an"], n)
        print("\r" + " " * 30 + "\r", end="", flush=True)
    return c["cache"][key]


def get_rms(c):
    key = ("rms", round(c["fps"], 4), c["nframes"], tuple(sorted(c["an"].items())))
    if key not in c["cache"]:
        c["cache"][key] = rms_levels(c["samples"], c["nframes"], c["fps"], c["an"])
    return c["cache"][key]


def cap_rows(levels, fps, hold_s, fall):
    """Peak markers: jump up with the bar, wait a moment, then float down."""
    dt = 1.0 / fps
    n = len(levels[0])
    caps, hold = [0.0] * n, [0.0] * n
    out = []
    for row in levels:
        for i, p in enumerate(row):
            if p >= caps[i]:
                caps[i], hold[i] = p, hold_s
            elif hold[i] > 0:
                hold[i] -= dt
            else:
                caps[i] = max(p, caps[i] - fall * dt)
        out.append(list(caps))
    return out


# ---------------- drawing ----------------
def shape(d, x0, y0, x1, y1, fill, rounded=True, flat_bottom=False, radius=None):
    """Bar from x0..x1 / y0..y1 (the far edge is exclusive, so pixel-aligned bars stay crisp)."""
    x1 -= 1
    y1 -= 1
    if y1 <= y0 or x1 <= x0:
        return
    if not rounded:
        d.rectangle([x0, y0, x1, y1], fill=fill)
        return
    r = min(x1 - x0, y1 - y0) / 2.0
    if radius is not None:
        r = min(r, radius)
    try:
        if flat_bottom:
            d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=fill, corners=(True, True, False, False))
        else:
            d.rounded_rectangle([x0, y0, x1, y1], radius=r, fill=fill)
    except (AttributeError, TypeError):
        d.rectangle([x0, y0, x1, y1], fill=fill)


def make_bg(c):
    Image, ImageDraw = c["tools"]
    th, w, h = c["th"], c["w"], c["h"]
    img = Image.new("RGB", (w, h), th["bg"])
    if th["bg2"]:
        d = ImageDraw.Draw(img)
        for y in range(h):
            d.line([(0, y), (w, y)], fill=mix(th["bg"], th["bg2"], y / float(max(1, h - 1))))
    return img


def color_layer(c, mode, base, ext, x0, x1):
    """Picture whose colours show through the bar mask: solid / gradient (by height) / freq / rainbow."""
    Image, ImageDraw = c["tools"]
    th, w, h = c["th"], c["w"], c["h"]
    if mode == "solid":
        return Image.new("RGB", (w, h), th["main"])
    img = Image.new("RGB", (w, h), th["main"])
    d = ImageDraw.Draw(img)
    if mode == "gradient":
        for y in range(h):
            d.line([(0, y), (w, y)], fill=mix(th["main"], th["accent"], abs(y - base) / float(max(1, ext))))
    else:
        span = float(max(1, x1 - x0))
        for x in range(w):
            t = (x - x0) / span
            d.line([(x, 0), (x, h)], fill=hue_color(t) if mode == "rainbow" else mix(th["main"], th["accent"], t))
    return img


def bar_geometry(sc, lv, full, cy, minh):
    """(y0, y1) of one bar of level lv."""
    ht = max(minh, lv * full)
    if sc["mirror"]:
        return cy - ht / 2.0, cy + ht / 2.0
    base = cy + full / 2.0
    return base - ht, base


def build_bars(c):
    """Whole waveform as bars, the played part lights up while a playhead sweeps across."""
    Image, ImageDraw = c["tools"]
    sc, lay, th = c["sc"], c["lay"], c["th"]
    w, h, SS, nf = c["w"], c["h"], c["SS"], c["nframes"]
    margin = int(w * lay["margin"])
    n = sc["count"] or max(8, int((w - 2 * margin) / (w / 80.0)))
    pitch = (w - 2 * margin) / float(n)
    bw = max(SS, pitch * sc["width"])
    peaks = bin_peaks(c["samples"], n)
    ref = reference(peaks)
    lv = [min(1.0, min(1.0, p / ref) ** sc["gamma"] * sc["gain"]) for p in peaks]
    full, cy = h * lay["height"], h / 2.0
    minh = max(sc["min_height"] * h, bw if sc["rounded"] else 2 * SS)
    rects = []
    for i in range(n):
        x0 = margin + i * pitch + (pitch - bw) / 2.0
        y0, y1 = bar_geometry(sc, lv[i], full, cy, minh)
        rects.append((x0, y0, x0 + bw, y1))
    played = [mix(th["main"], th["accent"], lv[i]) if sc["gradient"] else th["main"] for i in range(n)]
    flat = not sc["mirror"]
    ph_w = sc["playhead_width"] * SS
    ph_y0, ph_y1 = max(0, cy - full / 2 - h * 0.03), min(h, cy + full / 2 + h * 0.03)

    def frame(k):
        prog = (k + 0.5) / nf
        split = prog * n
        img = c["bg"].copy()
        d = ImageDraw.Draw(img)
        for i, r in enumerate(rects):
            if i + 0.5 <= split:
                shape(d, r[0], r[1], r[2], r[3], played[i], sc["rounded"], flat)
            elif sc["show_unplayed"]:
                shape(d, r[0], r[1], r[2], r[3], th["dim"], sc["rounded"], flat)
        if sc["playhead"] and ph_w > 0:
            px = margin + prog * (w - 2 * margin)
            d.rectangle([px - ph_w / 2.0, ph_y0, px + ph_w / 2.0, ph_y1], fill=th["accent"])
        return img
    return frame


def build_scroll(c):
    """Bars scroll from right to left past a fixed 'now' line."""
    Image, ImageDraw = c["tools"]
    sc, lay, th = c["sc"], c["lay"], c["th"]
    w, h, SS, fps = c["w"], c["h"], c["SS"], c["fps"]
    dur = len(c["samples"]) / float(SR)
    bps = sc["bars_per_second"]
    nb = max(1, int(math.ceil(dur * bps)))
    peaks = bin_peaks(c["samples"], nb)
    ref = reference(peaks)
    lv = [min(1.0, min(1.0, p / ref) ** sc["gamma"] * sc["gain"]) for p in peaks]
    pitch = w / float(sc["bars_visible"])
    bw = max(SS, pitch * sc["width"])
    now = w * sc["now_position"]
    full, cy = h * lay["height"], h / 2.0
    minh = max(sc["min_height"] * h, bw if sc["rounded"] else 2 * SS)
    ys = [bar_geometry(sc, lv[i], full, cy, minh) for i in range(nb)]
    played = [mix(th["main"], th["accent"], lv[i]) if sc["gradient"] else th["main"] for i in range(nb)]
    flat = not sc["mirror"]
    ph_w = sc["playhead_width"] * SS
    ph_y0, ph_y1 = max(0, cy - full / 2 - h * 0.03), min(h, cy + full / 2 + h * 0.03)

    def frame(k):
        pos = (k / float(fps)) * bps                        # position in bar units
        i0 = max(0, int(math.floor(pos - now / pitch)) - 1)
        i1 = min(nb - 1, int(math.ceil(pos + (w - now) / pitch)) + 1)
        img = c["bg"].copy()
        d = ImageDraw.Draw(img)
        for i in range(i0, i1 + 1):
            x = now + (i + 0.5 - pos) * pitch
            past = x <= now
            if not past and not sc["show_unplayed"]:
                continue
            shape(d, x - bw / 2.0, ys[i][0], x + bw / 2.0, ys[i][1],
                  played[i] if past else th["dim"], sc["rounded"], flat)
        if sc["playhead"] and ph_w > 0:
            d.rectangle([now - ph_w / 2.0, ph_y0, now + ph_w / 2.0, ph_y1], fill=th["accent"])
        return img
    return frame


def build_scope(c):
    """Oscilloscope: the real shape of the sound right now, as a glowing line."""
    Image, ImageDraw = c["tools"]
    sc, lay, th = c["sc"], c["lay"], c["th"]
    w, h, SS, fps = c["w"], c["h"], c["SS"], c["fps"]
    samples = c["samples"]
    dur = len(samples) / float(SR)
    Lw = max(64, int(SR * sc["window_ms"] / 1000.0))
    ref = reference(bin_peaks(samples, max(1, int(dur * 1000.0 / sc["window_ms"]))))
    margin = int(w * lay["margin"])
    cy, amp = h / 2.0, h * lay["height"] / 2.0
    xs = [margin + j * (w - 2 * margin) / float(Lw - 1) for j in range(Lw)]
    core = (sc["line_width"] or max(2.5, c["H"] / 60.0)) * SS
    glow = core * sc["glow_size"]
    gain = sc["gain"]

    def frame(k):
        c0 = int(k / float(fps) * SR)
        chunk = samples[c0:c0 + 2 * Lw]
        start = 0
        if sc["trigger"]:                                   # steady picture: start on a rising zero crossing
            for i in range(1, min(Lw, len(chunk))):
                if chunk[i - 1] < 0 <= chunk[i]:
                    start = i
                    break
        seg = list(chunk[start:start + Lw])
        if len(seg) < Lw:
            seg += [0] * (Lw - len(seg))
        pts = [(xs[j], cy - clamp(seg[j] / float(ref) * gain, -1.0, 1.0) * amp) for j in range(Lw)]
        img = c["bg"].copy()
        d = ImageDraw.Draw(img)
        if sc["baseline"]:
            d.line([(margin, cy), (w - margin, cy)], fill=th["dim"], width=SS)
        if sc["glow"]:
            d.line(pts, fill=th["glow"], width=int(glow), joint="curve")
        d.line(pts, fill=th["main"], width=int(core), joint="curve")
        if sc["core"]:
            d.line(pts, fill=th["accent"], width=max(1, int(core / 3.5)), joint="curve")
        return img
    return frame


def build_fence(c):
    """Spectrum bars standing on a line (or growing from the middle): bass left, treble right."""
    Image, ImageDraw = c["tools"]
    v, th, lay = c["vis"], c["th"], c["lay"]
    w, h, W, SS = c["w"], c["h"], c["W"], c["SS"]
    n, S = v["count"], v["segments"]
    levels = get_levels(c, n)
    caps = cap_rows(levels, c["fps"], v["cap_hold"], v["cap_fall"]) if v["caps"] else None
    margin_px = int(W * lay["margin"])
    pitch_px = (W - 2 * margin_px) // n                     # whole pixels -> every bar crisp and equal
    if pitch_px < 2:
        raise RuntimeError(f"{n} bars do not fit in {W} px - use fewer bars (count) or a bigger size")
    bar_px = max(1, int(round(pitch_px * v["width"])))
    x_start = (W - n * pitch_px) // 2
    xs = [(x_start + i * pitch_px + (pitch_px - bar_px) // 2) * SS for i in range(n)]
    bw = bar_px * SS
    mirror = v["mirror"]
    full = int(round(h * lay["height"] / (2.0 * SS))) * 2 * SS
    cy = (h // (2 * SS)) * SS
    ext = full // 2 if mirror else full
    base = cy if mirror else cy + full // 2
    stub = max(v["min_height"] * h, 2.0 * SS)               # silent bars stay visible as short stumps
    cap_h = max(2 * SS, int(v["cap_height"] * h))
    rounded = v["rounded"] or v["dots"]
    grad = color_layer(c, v["color_mode"], base, ext, x_start * SS, (x_start + n * pitch_px) * SS)

    bg = c["bg"].copy()                                     # background + baseline + switched-off LED blocks
    bd = ImageDraw.Draw(bg)
    if v["baseline"]:
        yb = base if mirror else base + SS * 2
        bd.line([(xs[0], yb), (xs[-1] + bw, yb)], fill=th["dim"], width=SS)
    seg_pitch = ext / float(S) if S else 0.0
    seg_h = seg_pitch * (1 - v["segment_gap"]) if S else 0.0
    seg_r = None if v["dots"] else min(bw, seg_h) * 0.25

    def block(j, x0, up=True):
        """Rectangle of LED block j (0 = nearest the start line) of the bar starting at x0."""
        if mirror:
            off = j * seg_pitch + (seg_pitch - seg_h) / 2.0
            y0, y1 = (base - off - seg_h, base - off) if up else (base + off, base + off + seg_h)
        else:
            y1 = base - j * seg_pitch - (seg_pitch - seg_h) / 2.0
            y0 = y1 - seg_h
        if v["dots"]:
            d = min(bw, seg_h)
            xc, yc = x0 + bw / 2.0, (y0 + y1) / 2.0
            return xc - d / 2.0, yc - d / 2.0, xc + d / 2.0, yc + d / 2.0
        return x0, y0, x0 + bw, y1

    if S and v["show_unlit"]:
        for x0 in xs:
            for j in range(S):
                for up in ((True, False) if mirror else (True,)):
                    r = block(j, x0, up)
                    shape(bd, r[0], r[1], r[2], r[3], th["dim"], rounded, False, seg_r)

    def frame(k):
        lv = levels[k]
        img = bg.copy()
        mask = Image.new("L", (w, h), 0)
        md = ImageDraw.Draw(mask)
        for i in range(n):
            x0 = xs[i]
            if S:
                lit = int(lv[i] * S + 0.5)                  # block j is lit once the level reaches its middle
                for j in range(min(S, lit)):
                    for up in ((True, False) if mirror else (True,)):
                        r = block(j, x0, up)
                        shape(md, r[0], r[1], r[2], r[3], 255, rounded, False, seg_r)
            else:
                ht = int(round(max(stub, lv[i] * ext) / SS)) * SS
                if mirror:
                    shape(md, x0, base - ht, x0 + bw, base + ht, 255, rounded, False)
                else:
                    shape(md, x0, base - ht, x0 + bw, base, 255, rounded, True)
        img.paste(grad, (0, 0), mask)
        if caps:
            d = ImageDraw.Draw(img)
            for i in range(n):
                cl = caps[k][i]
                if cl > 0.02:
                    ch = cl * ext
                    for up in ((True, False) if mirror else (True,)):
                        yc = (base - ch - cap_h) if (up or not mirror) else base + ch
                        d.rectangle([xs[i], yc, xs[i] + bw, yc + cap_h], fill=th["accent"])
        return img
    return frame


def build_area(c):
    """Smooth filled spectrum curve."""
    Image, ImageDraw = c["tools"]
    v, th, lay = c["vis"], c["th"], c["lay"]
    w, h, SS = c["w"], c["h"], c["SS"]
    n = v["count"]
    levels = get_levels(c, n)
    margin = int(w * lay["margin"])
    x0, x1 = margin, w - margin
    full = h * lay["height"]
    cy = h / 2.0
    mirror = v["mirror"]
    ext = full / 2.0 if mirror else full
    base = cy if mirror else cy + full / 2.0
    step = 2 * SS
    xs = list(range(int(x0), int(x1) + 1, step))
    if xs[-1] != x1:
        xs.append(int(x1))
    pos = [(x - x0) / float(x1 - x0) * (n - 1) for x in xs]
    idx = [(min(int(p), n - 2), p - min(int(p), n - 2)) for p in pos]
    idx = [(i, f * f * (3 - 2 * f)) for i, f in idx]        # smoothstep between neighbouring bands
    grad = color_layer(c, v["color_mode"], base, ext, x0, x1)
    bg = c["bg"].copy()
    if v["baseline"]:
        ImageDraw.Draw(bg).line([(x0, base), (x1, base)], fill=th["dim"], width=SS)
    olw = max(1, int(v["outline_width"] * SS))
    ocol = th["accent"] if v["color_mode"] == "solid" else th["main"]

    def frame(k):
        lv = levels[k]
        hs = [(lv[i] * (1 - f) + lv[i + 1] * f) * ext for i, f in idx]
        top = [(x, base - max(1.0, ht)) for x, ht in zip(xs, hs)]
        img = bg.copy()
        if v["fill"]:
            mask = Image.new("L", (w, h), 0)
            md = ImageDraw.Draw(mask)
            if mirror:
                bot = [(x, base + max(1.0, ht)) for x, ht in zip(xs, hs)]
                md.polygon(top + bot[::-1], fill=255)
            else:
                md.polygon(top + [(xs[-1], base), (xs[0], base)], fill=255)
            img.paste(grad, (0, 0), mask)
        if v["outline"] and olw > 0:
            d = ImageDraw.Draw(img)
            d.line(top, fill=ocol, width=olw, joint="curve")
            if mirror:
                d.line([(x, base + max(1.0, ht)) for x, ht in zip(xs, hs)], fill=ocol, width=olw, joint="curve")
        return img
    return frame


def build_radial(c):
    """Spectrum bars around a circle."""
    Image, ImageDraw = c["tools"]
    v, th, lay = c["vis"], c["th"], c["lay"]
    w, h, SS, fps = c["w"], c["h"], c["SS"], c["fps"]
    n = v["count"]
    nb = (n + 1) // 2 if v["mirror"] else n
    levels = get_levels(c, nb)
    cx, cy = w / 2.0, h / 2.0
    R = min(w, h) / 2.0 * lay["height"]
    r0 = R * v["inner"]
    lmax = min(R * v["length"], R - r0)
    bw = max(SS * 1.5, 2 * math.pi * r0 / n * v["width"])
    minl = max(v["min_height"] * lmax, bw * 0.5)
    mode = v["color_mode"]
    bg = c["bg"].copy()
    if v["ring"]:
        ImageDraw.Draw(bg).ellipse([cx - r0, cy - r0, cx + r0, cy + r0], outline=th["dim"], width=SS)

    def frame(k):
        lv = levels[k]
        rot = math.radians(v["spin"] * k / float(fps))
        img = bg.copy()
        d = ImageDraw.Draw(img)
        for i in range(n):
            j = i if (not v["mirror"] or i < nb) else n - 1 - i
            L = max(minl, lv[j] * lmax)
            ang = -math.pi / 2.0 + 2 * math.pi * i / n + rot
            ca, sa = math.cos(ang), math.sin(ang)
            x0, y0 = cx + r0 * ca, cy + r0 * sa
            x1, y1 = cx + (r0 + L) * ca, cy + (r0 + L) * sa
            nx, ny = -sa * bw / 2.0, ca * bw / 2.0
            if mode == "solid":
                col = th["main"]
            elif mode == "gradient":
                col = mix(th["main"], th["accent"], lv[j])
            elif mode == "rainbow":
                col = hue_color(i / float(n))
            else:
                col = mix(th["main"], th["accent"], j / float(max(1, nb - 1)))
            d.polygon([(x0 + nx, y0 + ny), (x0 - nx, y0 - ny), (x1 - nx, y1 - ny), (x1 + nx, y1 + ny)], fill=col)
            if v["rounded"]:
                d.ellipse([x1 - bw / 2.0, y1 - bw / 2.0, x1 + bw / 2.0, y1 + bw / 2.0], fill=col)
        return img
    return frame


def build_siri(c):
    """Flowing ribbon of sine lines whose height follows the loudness."""
    Image, ImageDraw = c["tools"]
    v, th, lay = c["vis"], c["th"], c["lay"]
    w, h, SS, fps = c["w"], c["h"], c["SS"], c["fps"]
    loud = get_rms(c)
    margin = int(w * lay["margin"])
    cy, amp = h / 2.0, h * lay["height"] / 2.0 * v["amplitude"]
    L = v["layers"]
    xs = list(range(margin, w - margin + 1, 2 * SS))
    env = [math.sin(math.pi * (x - margin) / float(w - 2 * margin)) ** v["sharpness"] for x in xs]
    base_w = (v["thickness"] or max(2.5, c["H"] / 45.0)) * SS
    cols = [th["main"] if v["color_mode"] == "solid" else mix(th["main"], th["accent"], l / float(max(1, L - 1)))
            for l in range(L)]

    def frame(k):
        t = k / float(fps)
        lvl = loud[k]
        img = c["bg"].copy()
        d = ImageDraw.Draw(img)
        for l in range(L - 1, -1, -1):                      # back to front
            f = v["waves"] * (0.75 + 0.3 * l)
            ph = l * 1.9 + v["speed"] * t * (1.3 + 0.55 * l)
            a = amp * (0.12 + 0.88 * lvl) * (1.0 - 0.14 * l)
            pts = []
            for x, e in zip(xs, env):
                u = (x - margin) / float(w - 2 * margin)
                y = math.sin(2 * math.pi * f * u + ph) + 0.35 * math.sin(2 * math.pi * f * 2.1 * u - 1.3 * ph)
                pts.append((x, cy + a * e * y / 1.35))
            d.line(pts, fill=cols[l], width=max(1, int(base_w * (1.25 - 0.12 * l))), joint="curve")
        return img
    return frame


BUILDERS = {"bars": build_bars, "scroll": build_scroll, "scope": build_scope, "fence": build_fence,
            "radial": build_radial, "siri": build_siri, "area": build_area}


def load_font(path, px):
    from PIL import ImageFont
    cands = [path] if path else []
    cands += [FONT_FILE, "/system/fonts/Roboto-Bold.ttf", "/system/fonts/Roboto-Regular.ttf",
              "/system/fonts/RobotoStatic-Regular.ttf", "/system/fonts/DroidSans-Bold.ttf",
              "/system/fonts/DroidSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
    for f in cands:
        if f and os.path.isfile(f):
            try:
                return ImageFont.truetype(f, px)
            except Exception:
                pass
    try:
        return ImageFont.load_default(size=px)
    except TypeError:
        return ImageFont.load_default()


def build_overlay(c):
    """Optional progress bar + text label drawn on top of any style. Returns f(img, k) or None."""
    cfg, th = c["cfg"], c["th"]
    pb, tx = cfg["progress_bar"], cfg["text"]
    if not pb["enabled"] and not tx["enabled"]:
        return None
    Image, ImageDraw = c["tools"]
    w, h, SS, fps, nf = c["w"], c["h"], c["SS"], c["fps"], c["nframes"]
    bar_h = max(SS, int(h * pb["height"]))
    bar_y = h - bar_h if pb["position"] == "bottom" else 0
    total = fmt_time(c["dur"])
    pos_x = pos_y = None
    font = None
    if tx["enabled"]:
        font = load_font(tx["font"], max(8, int(h * tx["size"])))
        sample = str(tx["content"]).format(name=c["name"], time="0:00", total=total)
        bb = ImageDraw.Draw(Image.new("L", (1, 1))).textbbox((0, 0), sample, font=font)
        tw, thh = bb[2] - bb[0], bb[3] - bb[1]
        padx, pady = int(w * max(0.02, cfg["layout"]["margin"])), int(h * 0.035)
        p = tx["position"]
        pos_x = padx if p.endswith("left") else (w - padx - tw) if p.endswith("right") else (w - tw) // 2
        if p.startswith("top"):
            pos_y = pady + (bar_h if pb["enabled"] and pb["position"] == "top" else 0)
        elif p.startswith("bottom"):
            pos_y = h - pady - thh - (bar_h if pb["enabled"] and pb["position"] == "bottom" else 0)
        else:
            pos_y = (h - thh) // 2
        pos_x -= bb[0]
        pos_y -= bb[1]

    def overlay(img, k):
        d = ImageDraw.Draw(img)
        if pb["enabled"]:
            d.rectangle([0, bar_y, w, bar_y + bar_h], fill=th["dim"])
            d.rectangle([0, bar_y, int(w * (k + 1) / float(nf)), bar_y + bar_h], fill=th["prog"])
        if tx["enabled"]:
            txt = str(tx["content"]).format(name=c["name"], time=fmt_time(k / float(fps)), total=total)
            d.text((pos_x, pos_y), txt, font=font, fill=th["text"])
    return overlay


# ---------------- frames -> files ----------------
def is_crisp(style, vis, cfg, th):
    """Plain rectangular spectrum bars sit on whole pixels: no anti-aliasing is needed, so they are drawn
    1:1 and (for transparency) in one pass - about 8x faster."""
    if ENGINE[style] != "fence" or vis["rounded"] or vis["dots"] or vis["segments"]:
        return False
    if cfg["text"]["enabled"] or cfg["progress_bar"]["enabled"]:
        return False
    return all(max(th[k]) >= 8 for k in ("main", "accent", "dim"))


def make_ctx(samples, style, cfg, th, size, fps, tools, name, cache):
    W, H = size
    nframes = max(2, int(len(samples) / float(SR) * fps))
    if nframes > cfg["max_frames"]:
        raise RuntimeError(f"that would be {nframes} frames - too long. Use --seconds "
                           f"{int(cfg['max_frames'] / fps)} (or a lower --fps), or add --force if you really want it.")
    vis, an = style_params(cfg, style)
    crisp = is_crisp(style, vis, cfg, th)
    SS = 1 if crisp else cfg["smooth"]
    return dict(samples=samples, nframes=nframes, fps=fps, W=W, H=H, w=W * SS, h=H * SS, SS=SS, th=th, cfg=cfg,
                vis=vis, an=an, sc=vis, lay=cfg["layout"], tools=tools, name=name, dur=nframes / float(fps),
                cache=cache, crisp=crisp)


def frames_iter(c, style, transparent):
    """Yields the finished pictures at the final size: RGBA when transparent, else RGB."""
    Image, ImageDraw = c["tools"]
    from PIL import ImageChops
    W, H, w, h, SS, nf = c["W"], c["H"], c["w"], c["h"], c["SS"], c["nframes"]
    build = BUILDERS[ENGINE[style]]
    overlay = build_overlay(c)
    box = getattr(getattr(Image, "Resampling", Image), "BOX")
    crisp = c["crisp"]
    if transparent and crisp:
        cb = dict(c)                                        # one pass on black: bar pixels are exact
        cb["bg"] = Image.new("RGB", (w, h), (0, 0, 0))
        fb = build(cb)
    elif transparent:
        # draw every frame twice (on black and on white): the difference gives the exact transparency
        cb = dict(c)
        cb["bg"] = Image.new("RGB", (w, h), (0, 0, 0))
        cw = dict(c)
        cw["bg"] = Image.new("RGB", (w, h), (255, 255, 255))
        fb, fw = build(cb), build(cw)
    else:
        c["bg"] = make_bg(c)
        fr = build(c)
    last = -1
    t_start = time.time()
    for k in range(nf):
        if transparent and crisp:
            B = fb(k)
            r_, g_, b_ = B.split()
            out = B.convert("RGBA")
            out.putalpha(ImageChops.lighter(r_, ImageChops.lighter(g_, b_)).point(SOLID_IF_LIT))
        elif transparent:
            B, Wt = fb(k), fw(k)
            if overlay:
                overlay(B, k)
                overlay(Wt, k)
            alpha = ImageChops.invert(ImageChops.subtract(Wt, B).convert("L"))
            pm = Image.merge("RGBa", tuple(B.split()) + (alpha,))
            if SS != 1:
                pm = pm.resize((W, H), box)
            out = pm.convert("RGBA")
        else:
            out = fr(k)
            if overlay:
                overlay(out, k)
            if SS != 1:
                out = out.resize((W, H), box)
        yield out
        pct = (k + 1) * 100 // nf
        if pct // 5 != last // 5:
            eta = (time.time() - t_start) * (nf - k - 1) / float(k + 1)
            print(f"\r    drawing {pct:3d}%   (about {fmt_time(eta)} left)   ", end="", flush=True)
            last = pct
    print("\r" + " " * 48 + "\r", end="", flush=True)


def pipe_frames(cmd, frames):
    """Feed raw frames to ffmpeg one by one (memory stays flat however long the file is)."""
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        for im in frames:
            p.stdin.write(im.tobytes())
        p.stdin.close()
    except BrokenPipeError:
        pass
    except BaseException:
        p.kill()
        raise
    err = p.stderr.read().decode("utf-8", "replace").strip().splitlines()
    if p.wait() != 0:
        raise RuntimeError("ffmpeg failed: " + (err[-1] if err else "unknown error"))


def write_gif(target, frames, c, cfg, th, transparent, rainbow, delay_cs):
    """GIF with one fixed palette for every frame (no flicker); transparent pixels use a reserved colour."""
    import tempfile
    Image = c["tools"][0]
    tmp = tempfile.mkdtemp(prefix="wfgif_")
    try:
        pal_png = os.path.join(tmp, "pal.png")
        flat = make_palette(th, Image, transparent, rainbow).getpalette()
        px = [(flat[3 * i], flat[3 * i + 1], flat[3 * i + 2], 255) for i in range(256)]
        if transparent:
            px[255] = (0, 0, 0, 0)
        pim = Image.new("RGBA", (16, 16))
        pim.putdata(px)
        pim.save(pal_png)
        filt = "[0:v][1:v]paletteuse=dither=none" + (":alpha_threshold=128" if transparent else "")
        cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "rawvideo",
               "-pix_fmt", "rgba" if transparent else "rgb24", "-s", f"{c['W']}x{c['H']}",
               "-framerate", f"{100.0 / delay_cs:.6f}", "-i", "-", "-i", pal_png,
               "-filter_complex", filt, "-loop", str(cfg["loop"]), "-f", "gif", target]
        pipe_frames(cmd, frames)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def write_mov(target, frames, c, cfg, transparent, src, start):
    W, H, fps = c["W"], c["H"], c["fps"]
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "rgba" if transparent else "rgb24",
           "-s", f"{W}x{H}", "-framerate", f"{fps:.6f}", "-i", "-"]
    audio = cfg["mov"]["audio"] is True or (cfg["mov"]["audio"] == "solid" and not transparent)
    if audio and not src:
        audio = False
    if audio:
        cmd += ["-ss", str(start), "-t", f"{c['dur']:.3f}", "-i", src]
    if transparent:
        codec = cfg["mov"]["codec"]
        if codec == "prores":
            cmd += ["-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le", "-vendor", "apl0"]
        elif codec == "qtrle":
            cmd += ["-c:v", "qtrle", "-pix_fmt", "argb"]
        else:
            cmd += ["-c:v", "png", "-pix_fmt", "rgba"]
    else:
        cmd += ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", "-preset", "medium"]
    cmd += ["-map", "0:v:0"]
    if audio:
        cmd += ["-map", "1:a:0?", "-c:a", "aac", "-b:a", "192k", "-shortest"]
    repeat = cfg["mov"]["repeat"]
    first = target if repeat <= 1 else target + ".once.mov"
    cmd += [first]
    pipe_frames(cmd, frames)
    if repeat > 1:                                          # play the whole clip (picture + sound) several times
        try:
            r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-stream_loop", str(repeat - 1),
                                "-i", first, "-c", "copy", target], capture_output=True)
            if r.returncode != 0:
                raise RuntimeError("ffmpeg failed to repeat the clip: "
                                   + (r.stderr.decode("utf-8", "replace").strip().splitlines() or ["?"])[-1])
        finally:
            try:
                os.remove(first)
            except OSError:
                pass


def make_output(samples, style, fmt, target, cfg, th, size, tools, name, src, rainbow, transparent, cache=None):
    if fmt == "gif":
        delay_cs = max(2, int(round(100.0 / float(cfg["fps"]))))      # GIF frame delay is counted in 1/100 s
        fps = 100.0 / delay_cs
    else:
        fps, delay_cs = float(cfg["fps"]), 0
    c = make_ctx(samples, style, cfg, th, size, fps, tools, name, {} if cache is None else cache)
    frames = frames_iter(c, style, transparent)
    if fmt == "gif":
        write_gif(target, frames, c, cfg, th, transparent, rainbow, delay_cs)
    else:
        write_mov(target, frames, c, cfg, transparent, src, float(cfg["start"]))
    return c["nframes"], c["dur"]



# ---------------- guide folder ("راهنما") with examples ----------------
def demo_samples(seconds=4.0):
    """A little made-up song (kick, bass, melody, hi-hats) so the examples need no audio file."""
    n = int(SR * seconds)
    rng = random.Random(7)
    out = array.array("h", [0]) * n
    bass = [55.0, 55.0, 65.41, 49.0]
    mel = [440.0, 523.25, 659.25, 587.33, 783.99, 659.25, 523.25, 392.0]
    for i in range(n):
        t = i / float(SR)
        tb = t % 0.5
        kick = math.sin(2 * math.pi * (50 * tb + 4.8 * (1 - math.exp(-25 * tb)))) * math.exp(-7 * tb)
        b = math.sin(2 * math.pi * bass[int(t / 2.0) % 4] * t) * (0.5 + 0.5 * math.exp(-3 * (t % 0.5))) * 0.55
        f = mel[int(t / 0.25) % 8]
        m = (math.sin(2 * math.pi * f * t) + 0.4 * math.sin(4 * math.pi * f * t)) * math.exp(-5 * (t % 0.25)) * 0.22
        ht = (t + 0.125) % 0.25
        hat = (rng.random() * 2 - 1) * math.exp(-60 * ht) * 0.25 if ht < 0.05 else 0.0
        swell = 0.6 + 0.4 * math.sin(2 * math.pi * t / 4.0) ** 2
        out[i] = int(clamp((0.85 * kick + b + m + hat) * swell * 0.8, -1.0, 1.0) * 32767)
    return out


def render_still(samples, style, gcfg, th, size, tools, k, cache):
    Image = tools[0]
    c = make_ctx(samples, style, gcfg, th, size, 25.0, tools, "demo", cache)
    c["bg"] = make_bg(c)
    img = BUILDERS[ENGINE[style]](c)(min(k, c["nframes"] - 1))
    if c["SS"] != 1:
        img = img.resize(size, getattr(getattr(Image, "Resampling", Image), "BOX"))
    return img


def contact_sheet(tools, tiles, cols, tile, gap=6):
    Image = tools[0]
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile[0] + (cols + 1) * gap, rows * tile[1] + (rows + 1) * gap), (40, 40, 48))
    for i, im in enumerate(tiles):
        x = gap + (i % cols) * (tile[0] + gap) + (tile[0] - im.width) // 2
        y = gap + (i // cols) * (tile[1] + gap) + (tile[1] - im.height) // 2
        sheet.paste(im, (x, y))
    return sheet


def guide_text():
    lines = ["راهنمای «ویو فرم گیف»", "=" * 24, "",
             "این پوشه فقط بار اول ساخته می‌شود. هر وقت خواستی دوباره بسازی:   python waveform_gif.py --guide", "",
             "۱) پوشه‌ها و فایل‌ها",
             "   input/           فایل صوتی یا ویدیو را اینجا بگذار (mp3، wav، m4a، mp4، mov ...)",
             "   output/          خروجی‌ها اینجا ساخته می‌شود",
             "   config.json      همه‌ی تنظیمات: رنگ، سبک، اندازه، دقت تحلیل ...",
             "   config_help.txt  توضیح هر تنظیم (انگلیسی؛ یک کپی هم داخل همین پوشه است)",
             "   راهنما/          همین پوشه: رنگ_ها.png و سبک_ها.png را ببین و انتخاب کن", "",
             "۲) برای هر فایل چه چیزی ساخته می‌شود؟ (اسم = اسم فایل تو، سبک = مثلاً fence)",
             "   اسم_سبک.gif               گیف با زمینه‌ی سیاه؛ همه‌جا نشان داده می‌شود",
             "   اسم_سبک_transparent.gif   گیف بدون پس‌زمینه (برای گذاشتن روی ویدیوی خودت)",
             "   اسم_سبک.mov               ویدیوی MOV با زمینه و با صدای خودت؛ برای دیدن و شنیدن نتیجه",
             "   اسم_سبک_transparent.mov   MOV بدون پس‌زمینه (بدون صدا)",
             "   اگر فقط یکی را می‌خواهی:  --solid (فقط با زمینه)   --transparent (فقط بدون زمینه)",
             "                          --format gif   یا   --format mov", "",
             "۳) انتخاب سبک   (--style نام)   نمونه‌ی هر کدام در پوشه‌ی نمونه_گیف است"]
    for k in STYLES:
        lines.append("   %-10s %s" % (k, STYLE_FA[k]))
    lines += ["", "   چند سبک با هم:   --style fence,radial        همه‌ی سبک‌ها:   --style all", "",
              "۴) انتخاب رنگ (تم)   (--theme نام)   همه‌ی رنگ‌ها در رنگ_ها.png دیده می‌شود"]
    for k in THEMES:
        lines.append("   %-12s %s" % (k, THEME_FA.get(k, "")))
    lines += ["", "   چند رنگ با هم:  --theme neon,ice        همه‌ی رنگ‌ها:  --theme all        تصادفی:  --theme random",
              "   رنگ دلخواه:      --color ff8800 --bg 000000      یا در config.json بخش custom_themes", "",
              "۵) دقت و تشخیص صدا   (بخش analysis در config.json)",
              "   precision    auto | fast | high | ultra   ← با numpy دقیق‌تر است:  pkg install python-numpy",
              "   dynamics     0 تا 1: بخش‌های ساکت آهنگ هم بلند و واضح دیده شوند",
              "   punch        0 تا 1: ضربه‌ها (درام) تندتر و محسوس‌تر",
              "   balance      0 تا 1: زیرها هم مثل بم‌ها حرکت کنند",
              "   floor_db     هرچه کوچک‌تر (مثلاً -70) صداهای ضعیف‌تر هم دیده شوند",
              "   max_freq     بالاترین فرکانس (مثلاً 4000 = بیشتر روی بم و صدای انسان)",
              "   smooth_bands نرمی میله‌های کنار هم",
              "   release_ms   سرعت افتادن میله‌ها (بیشتر = نرم‌تر)", "",
              "۶) نمونه‌ی دستورها",
              "   python waveform_gif.py",
              "   python waveform_gif.py --style radial --size 500x500 --theme cyber",
              "   python waveform_gif.py --style fence --theme ocean --format mov",
              "   python waveform_gif.py --style led,dots --theme all",
              "   python waveform_gif.py --set analysis.precision=ultra --set analysis.punch=0.6",
              "   python waveform_gif.py --set mov.repeat=3        (MOV را سه بار پشت هم تکرار می‌کند)",
              "   python waveform_gif.py --list                    (همه‌ی سبک‌ها و گزینه‌ها)",
              "   python waveform_gif.py --reset-config            (برگرداندن تنظیمات به حالت اول)", "",
              "۷) نکته‌ها",
              "   فایل‌های بدون پس‌زمینه در گالری روی زمینه‌ی سفید یا سیاه دیده می‌شوند؛ میله‌ی سفید روی سفید",
              "   نامرئی است. آن را روی ویدیوی خودت در یک ویرایشگر بگذار.",
              "   کدک MOV بدون پس‌زمینه:  qtrle (پیش‌فرض، حجم متوسط) | prores (سنگین، برای نرم‌افزارهای حرفه‌ای)",
              "   | png (خیلی کم‌حجم).  تغییر:  --set mov.codec=prores",
              "   متن فارسی روی گیف فقط با فونت مناسب درست دیده می‌شود (فایل font.ttf را در پوشه‌ی اصلی بگذار)."]
    return "\n".join(lines) + "\n"


def make_guide(base, tools, force=False):
    """First run: examples of every colour theme and every style in the folder راهنما."""
    folder = os.path.join(base, GUIDE_DIR)
    if os.path.isdir(folder) and not force:
        return
    print("making the guide folder with examples (first run only) ...")
    try:
        gifs = os.path.join(folder, "نمونه_گیف")
        os.makedirs(gifs, exist_ok=True)
        gcfg = copy.deepcopy(DEFAULT_CONFIG)
        gcfg["custom_themes"] = {}
        themes = {k: dict(v) for k, v in THEMES.items()}
        demo = demo_samples(4.0)
        cache = {}
        font = load_font(None, 15)
        Image, ImageDraw = tools

        def label(im, text, th, tw=360):
            """A tile: a dark strip with the name on top, the picture under it."""
            tile = Image.new("RGB", (tw, 128), (28, 28, 34))
            tile.paste(im, ((tw - im.width) // 2, 18))
            ImageDraw.Draw(tile).text((8, 1), text, font=font, fill=(255, 255, 255))
            return tile

        tiles = []                                           # 1) every colour theme
        for name in themes:
            th = resolve_theme(gcfg, themes, name)
            tiles.append(label(render_still(demo, "neon", gcfg, th, (360, 110), tools, 55, cache), name, th))
        contact_sheet(tools, tiles, 3, (360, 128)).save(os.path.join(folder, "رنگ_ها.png"))

        tiles = []                                           # 2) every style + one example GIF each
        for style in STYLES:
            th = resolve_theme(gcfg, themes, "white" if style in ("fence", "bars") else "neon")
            size = (110, 110) if style == "radial" else (360, 110)
            im = render_still(demo, style, gcfg, th, size, tools, 55, cache)
            tiles.append(label(im, style, th))
            gsize = (240, 240) if style == "radial" else (480, 160)
            rainbow = style_params(gcfg, style)[0].get("color_mode") == "rainbow"
            make_output(demo, style, "gif", os.path.join(gifs, style + ".gif"), gcfg, th, gsize, tools, "demo",
                        None, rainbow, False, cache)
        contact_sheet(tools, tiles, 2, (360, 128)).save(os.path.join(folder, "سبک_ها.png"))

        with open(os.path.join(folder, "راهنما.txt"), "w", encoding="utf-8") as fh:
            fh.write(guide_text())
        with open(os.path.join(folder, "config_help.txt"), "w", encoding="utf-8") as fh:
            fh.write(OPTIONS_TEXT)
        for f in os.listdir(folder):
            media_scan(os.path.join(folder, f))
        print(f"  done: {folder}")
    except Exception as e:
        print(f"  (could not finish the guide folder: {e})")


def scan_input(inp):
    good, ignored = [], []
    for f in sorted(os.listdir(inp), key=str.lower):
        p = os.path.join(inp, f)
        if not os.path.isfile(p) or f.startswith("."):
            continue
        if f.lower().endswith(AUDIO_EXT + VIDEO_EXT):
            good.append(p)
        else:
            ignored.append(f)
    return good, ignored


def cmd_list(cfg):
    print("STYLES   (--style NAME  or  \"style\" in config.json)")
    info = {"fence": "thin spectrum bars on a line - the classic look", "neon": "fat rounded gradient bars + peak caps",
            "rounded": "rounded spectrum bars", "formation": "rounded bars growing up and down from the middle",
            "pills": "a few big pills", "led": "LED meter blocks", "dots": "dot-matrix equalizer",
            "rainbow": "rainbow coloured rounded bars", "radial": "bars around a circle (use a square size)",
            "siri": "flowing multi-colour ribbon lines", "area": "smooth filled spectrum curve",
            "bars": "whole waveform + moving playhead", "scroll": "bars scroll past a centre line",
            "scope": "oscilloscope line"}
    for s in STYLES:
        extra = ""
        if ENGINE[s] in NULLABLE:
            vis, an = style_params(cfg, s)
            extra = "   [%s%s, %s %g-%g Hz]" % (
                ("%d bars" % vis["count"]) if "count" in vis else "%d lines" % vis["layers"],
                (", " + vis["color_mode"]) if "color_mode" in vis else "", an["scale"], an["min_freq"], an["max_freq"])
        print("  %-10s %s%s" % (s, info[s], extra))
    print("\nTHEMES  (--theme NAME, or \"random\")")
    for k, t in all_themes(cfg).items():
        print("  %-12s main #%02x%02x%02x   background #%02x%02x%02x" % ((k,) + tuple(t["main"]) + tuple(t["bg"])))
    print("\n" + OPTIONS_TEXT)


def main():
    ap = argparse.ArgumentParser(description="Make animated waveform GIFs / MOVs (transparent) from audio or video files. "
                                             "Everything can also be set in config.json.")
    ap.add_argument("files", nargs="*", help="optional: convert just these files instead of everything in input/")
    ap.add_argument("--style", metavar="NAME", help="fence neon rounded formation pills led dots rainbow radial siri "
                                                    "area bars scroll scope | all  (or a comma list)")
    ap.add_argument("--theme", metavar="NAME", help="colour theme (--list shows them) or random")
    ap.add_argument("--format", metavar="F", help="gif | mov | both")
    ap.add_argument("--solid", action="store_true", help="draw a background instead of transparent")
    ap.add_argument("--transparent", action="store_true", help="no background (default)")
    ap.add_argument("--color", metavar="HEX", help="main colour, e.g. ff8800")
    ap.add_argument("--accent", metavar="HEX", help="highlight colour")
    ap.add_argument("--bg", metavar="HEX", help="background colour (with --solid)")
    ap.add_argument("--size", metavar="WxH", help="picture size, e.g. 720x180")
    ap.add_argument("--fps", type=float, help="frames per second")
    ap.add_argument("--seconds", type=float, help="how many seconds to use (0 = whole file)")
    ap.add_argument("--start", type=float, help="start at this second")
    ap.add_argument("--bars", type=int, metavar="N", help="number of bars")
    ap.add_argument("--set", action="append", metavar="KEY=VALUE",
                    help="any config option for this run, e.g. --set fence.count=80 (can be repeated)")
    ap.add_argument("--config", metavar="FILE", help="use another config file")
    ap.add_argument("--reset-config", action="store_true", help="write a fresh default config.json (old one kept as .bak)")
    ap.add_argument("--list", action="store_true", help="show styles, themes and every config option")
    ap.add_argument("--input", metavar="DIR", help="input folder (default: <Movies>/Waveform GIF/input)")
    ap.add_argument("--output", metavar="DIR", help="output folder (default: <Movies>/Waveform GIF/output)")
    ap.add_argument("--force", action="store_true", help="allow very long files")
    ap.add_argument("--guide", action="store_true", help="(re)make the examples folder \u0631\u0627\u0647\u0646\u0645\u0627")
    ap.add_argument("--no-guide", action="store_true", help="don't make the examples folder")
    a = ap.parse_args()
    print(f"waveform_gif v{VERSION}")

    base, inp, out = setup_folders(a)
    cfg = load_config(base, a.config, a.reset_config)
    apply_cli(cfg, a)
    validate_config(cfg)
    if a.list:
        cmd_list(cfg)
        return

    try:
        from PIL import Image, ImageDraw
    except ImportError:
        raise SystemExit("Pillow is missing. In Termux:  pkg install python-pillow   (or: pip install pillow)")
    if shutil.which("ffmpeg") is None:
        raise SystemExit("ffmpeg is missing. In Termux:  pkg install ffmpeg")

    size = parse_size(cfg["size"])
    themes = all_themes(cfg)
    tools = (Image, ImageDraw)
    precision = set_precision(cfg)
    if (cfg["guide"] and not a.no_guide) or a.guide:
        make_guide(base, tools, force=a.guide)
    styles, formats = cfg["_styles"], cfg["_formats"]
    theme_names = cfg["_themes"]
    pattern = str(cfg["output"]["name"])
    if len(theme_names) > 1 and "{theme}" not in pattern:
        pattern += "_{theme}"
    variants = [False, True] if cfg["transparent"] == "both" else [bool(cfg["transparent"])]
    seconds, start = float(cfg["seconds"]), float(cfg["start"])

    if a.files:
        files, missing = [], []
        for f in a.files:
            (files if os.path.isfile(f) else missing).append(os.path.abspath(f) if os.path.isfile(f) else f)
        if missing:
            print("not found: " + ", ".join(missing))
    else:
        files, ignored = scan_input(inp)
        print(f"input folder: {inp}\n  {len(files)} audio/video file(s)")
        if ignored:
            print("  ignored (not audio or video): " + ", ".join(ignored[:8]) + (" ..." if len(ignored) > 8 else ""))
    if not files:
        raise SystemExit("\nNothing to convert. Put audio (.mp3 .wav .m4a ...) or video (.mp4 .mov ...) in the "
                         f"input folder and run again:\n  {inp}")

    print(f"{len(files)} file(s) x {len(styles)} style(s) x {len(theme_names)} theme(s) x {'+'.join(formats)} | "
          f"{size[0]}x{size[1]} | analysis {precision} | "
          f"{cfg['fps']:g} fps | " + (f"{seconds:g} s from second {start:g}" if seconds else f"whole file from second {start:g}")
          + f" | " + " + ".join("transparent" if t else "solid background" for t in variants)
          + f"\noutput folder: {out}\n")
    made, failed, t_all = 0, 0, time.time()
    for j, path in enumerate(files, 1):
        name = os.path.splitext(os.path.basename(path))[0]
        print(f"[{j}/{len(files)}] {os.path.basename(path)}")
        stem = clean_stem(path)
        file_cache = {}                                      # the sound analysis is shared by all outputs of a file
        todo = []
        for style in styles:
            for tname in theme_names:
                if tname == "random":
                    tname = random.Random(zlib.crc32((stem + style).encode("utf-8"))).choice(sorted(themes))
                core = re.sub(r"[^\w\-.]+", "_", pattern.format(name=stem, style=style, theme=tname))
                for fmt in formats:
                    for tr in variants:
                        target = os.path.join(out, core + ("_transparent" if tr else "") + "." + fmt)
                        if cfg["output"]["skip_existing"] and os.path.exists(target):
                            print(f"  skip (already exists): {os.path.basename(target)}")
                            continue
                        todo.append((style, tname, fmt, tr, target))
        if not todo:
            continue
        try:
            samples = decode_audio(path, start, seconds)
        except KeyboardInterrupt:
            raise SystemExit("\nstopped.")
        except Exception as e:
            failed += 1
            print(f"  FAILED: {e}")
            continue
        for style, tname, fmt, tr, target in todo:
            t0 = time.time()
            try:
                th = resolve_theme(cfg, themes, tname)
                rainbow = style_params(cfg, style)[0].get("color_mode") == "rainbow"
                nframes, dur = make_output(samples, style, fmt, target, cfg, th, size, tools, name, path, rainbow, tr,
                                           file_cache)
            except KeyboardInterrupt:
                try:
                    os.remove(target)
                except OSError:
                    pass
                raise SystemExit("\nstopped.")
            except Exception as e:
                failed += 1
                print(f"  {os.path.basename(target)}: FAILED: {e}")
                try:
                    os.remove(target)
                except OSError:
                    pass
                continue
            made += 1
            mb = os.path.getsize(target) / 1048576.0
            media_scan(target)
            print(f"  saved {os.path.basename(target)}  ({mb:.1f} MB, {dur:.1f} s, {nframes} frames, "
                  f"{time.time() - t0:.0f} s to make)")
            if mb > 15:
                print("    note: big file - try a smaller size, lower fps or shorter seconds")
    print(f"\nDone: {made} file(s) made" + (f", {failed} failed" if failed else "")
          + f" in {time.time() - t_all:.0f} s.\nFolder: {out}")
    if True in variants and made:
        print("The *_transparent files have no background: a gallery shows them on white or black, so light bars can\n"
              "look empty there. Put them over your video to see the real result.")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
