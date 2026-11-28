PulseTerm 0.1.0 — Windows x64
==============================

کدام فایل را نصب کنم؟

  Installer\PulseTerm_0.1.0_x64-setup.exe      ← پیشنهادی برای بیشتر کاربران
      نصاب معمولی. هنگام نصب می‌پرسد «فقط برای من» (بدون Admin) یا «برای همهٔ کاربران».
      زبان نصاب انگلیسی یا فارسی است.
      اگر WebView2 روی سیستم نباشد، آن را از اینترنت نصب می‌کند (ویندوز ۱۰ و ۱۱ معمولاً آن را دارند).

  Installer\PulseTerm_0.1.0_x64_en-US.msi
      برای پخش سازمانی با GPO / Intune / SCCM. برای همهٔ کاربران نصب می‌شود.

  Portable\pulseterm.exe  (+ WebView2Loader.dll کنار آن)
      بدون نصب اجرا می‌شود. دو فایل باید کنار هم بمانند. WebView2 باید روی سیستم باشد.

  بستهٔ جداگانهٔ OFFLINE (فایل PulseTerm-0.1.0-windows-x64-offline.zip)
      برای شبکه‌های ایزوله یا صنعتی و ویندوز Server/LTSC بدون اینترنت.
      WebView2 کامل داخل نصاب است و حجم آن حدود ۲۹۰ مگابایت است.

نصب بی‌صدا (برای مدیران شبکه):
  PulseTerm_0.1.0_x64-setup.exe /S                 (برای کاربر جاری)
  PulseTerm_0.1.0_x64-setup.exe /S /AllUsers       (برای همهٔ کاربران، با Admin)
  msiexec /i PulseTerm_0.1.0_x64_en-US.msi /qn

بررسی سالم بودن فایل‌ها:
  certutil -hashfile <فایل> SHA256
  و مقایسه با SHA256SUMS.txt

نکته‌ها:
  - نصاب‌ها هنوز امضای دیجیتال ندارند، پس ویندوز هشدار «Unknown publisher / SmartScreen» نشان می‌دهد:
    More info ← Run anyway
  - داده‌ها (گاوصندوق رمزنگاری‌شده) در %APPDATA%\app.pulseterm.desktop ذخیره می‌شوند و با
    حذف برنامه پاک نمی‌شوند.
  - حذف برنامه: Settings ← Apps ← PulseTerm ← Uninstall
  - سیستم‌عامل‌های پشتیبانی‌شده: Windows 10 1809 یا جدیدتر، Windows 11، Windows Server 2019 یا جدیدتر (x64).
