PulseTerm 0.1.0 — Linux build kit
=================================

این بسته شامل کد کامل و ابزار ساخت نسخهٔ لینوکس است. خروجی ساخت این فایل‌هاست:
  PulseTerm_0.1.0_amd64.deb        (Debian / Ubuntu / Mint)
  PulseTerm_0.1.0_amd64.AppImage   (تقریباً همهٔ توزیع‌ها، بدون نصب)
  PulseTerm-0.1.0-1.x86_64.rpm     (Fedora / RHEL / Rocky / openSUSE)

چرا به‌صورت باینری آماده نیست؟ بستهٔ لینوکس فقط روی خود لینوکس ساخته می‌شود، چون به
کتابخانهٔ WebKitGTK لینوکس نیاز دارد. سیستمی که این بسته روی آن آماده شد ویندوز بود و
WSL و Docker نداشت.

---------------------------------------------------------------
روش ۱ — با Docker (پیشنهادی، روی هر سیستمی که Docker دارد، حتی ویندوز یا مک)
---------------------------------------------------------------
  tar xzf PulseTerm-0.1.0-linux-build-kit.tar.gz
  cd PulseTerm-0.1.0
  DOCKER_BUILDKIT=1 docker build -f Dockerfile.linux --output type=local,dest=release-linux .

  خروجی‌ها در پوشهٔ release-linux/ قرار می‌گیرند. زمان تقریبی ۱۵ تا ۲۵ دقیقه است.
  پایهٔ ساخت Ubuntu 22.04 است، پس AppImage روی بیشتر توزیع‌های فعلی اجرا می‌شود.

---------------------------------------------------------------
روش ۲ — مستقیم روی Ubuntu/Debian یا Fedora
---------------------------------------------------------------
  tar xzf PulseTerm-0.1.0-linux-build-kit.tar.gz
  cd PulseTerm-0.1.0
  bash scripts/build-linux.sh

  این اسکریپت کتابخانه‌های لازم را نصب می‌کند و برای این کار رمز sudo می‌خواهد.
  Rust را در صورت نبود نصب می‌کند. Node.js نسخهٔ ۲۰ یا بالاتر لازم است.
  خروجی‌ها در پوشهٔ release/ قرار می‌گیرند.

---------------------------------------------------------------
روش ۳ — GitHub Actions
---------------------------------------------------------------
  کد را در یک مخزن GitHub قرار دهید. workflow فایل .github/workflows/release.yml
  هم نسخهٔ ویندوز (MSVC) و هم بسته‌های لینوکس را می‌سازد.

---------------------------------------------------------------
نصب پس از ساخت
---------------------------------------------------------------
  Debian/Ubuntu:  sudo apt install ./PulseTerm_0.1.0_amd64.deb
  Fedora/RHEL:    sudo dnf install ./PulseTerm-0.1.0-1.x86_64.rpm
  AppImage:       chmod +x PulseTerm_0.1.0_amd64.AppImage && ./PulseTerm_0.1.0_amd64.AppImage

  برای کنسول سریال، کاربر باید عضو گروه dialout باشد (روی Fedora گروه uucp):
    sudo usermod -aG dialout $USER     (سپس یک بار log out و دوباره log in)

  برای باز کردن سریع گاوصندوق با Keyring، بستهٔ gnome-keyring یا KWallet لازم است.

راهنمای کامل: docs/BUILD.md
