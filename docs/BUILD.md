# راهنمای بیلد و ساخت فایل نصبی PulseTerm

> خروجی‌ها: ویندوز `.exe` (NSIS) و `.msi` (WiX) — لینوکس `.deb`، `.AppImage` و `.rpm`.
> هر سیستم‌عامل فقط بسته‌های خودش را می‌سازد (بسته‌های لینوکس را روی لینوکس بیلد کنید، یا از CI استفاده کنید).

## ۱. پیش‌نیازها

### مشترک
- **Node.js 20+** (تست شده با Node 24) و npm
- **Rust stable** از طریق [rustup](https://rustup.rs) (تست شده با 1.100)

### ویندوز ۱۰/۱۱ / Server (بیلد رسمی با MSVC)
همهٔ پیش‌نیازها را این اسکریپت نصب می‌کند: VS 2022 Build Tools (C++ و Windows SDK همراه با signtool)، Rust با toolchain مخصوص MSVC و Node LTS. هرکدام فقط در صورت نبودن نصب می‌شود. اسکریپت را در PowerShell با **Run as Administrator** اجرا کنید:
```bash
powershell -ExecutionPolicy Bypass -File scripts\setup-windows-build.ps1
```
- فایل `.cargo/config.toml` برای MSVC گزینهٔ `+crt-static` را فعال می‌کند. نتیجه یک فایل exe مستقل است که به VC++ Redistributable نیاز ندارد و WebView2Loader هم به‌صورت static داخلش لینک می‌شود (فایل DLL جدا لازم نیست).
- برای `.msi`، Tauri ابزار WiX را و برای `.exe` ابزار NSIS را در اولین بیلد خودکار دانلود می‌کند.
- **بدون دسترسی Admin:** از GitHub Actions استفاده کنید (بخش ۵).

### لینوکس (Debian / Ubuntu 22.04+)
```bash
sudo apt update
sudo apt install -y build-essential curl wget file pkg-config libssl-dev libwebkit2gtk-4.1-dev libxdo-dev libayatana-appindicator3-dev librsvg2-dev libsecret-1-dev
```
Fedora:
```bash
sudo dnf install -y webkit2gtk4.1-devel openssl-devel curl wget file libxdo-devel libappindicator-gtk3-devel librsvg2-devel libsecret-devel
sudo dnf group install -y "c-development"
```
`libsecret` برای ادغام اختیاری با Secret Service (GNOME Keyring / KWallet) لازم است.

## ۲. نصب وابستگی‌ها

```bash
npm install
```
> اگر npm (نسخهٔ 11.17+) اسکریپت postinstall پکیج `esbuild` را مسدود کرد و `vite` اجرا نشد:
```bash
npm approve-scripts esbuild
```

(اختیاری) بازسازی آیکون‌ها از روی طرح داخلی پروژه:
```bash
npm run icons
```

## ۳. اجرا در حالت توسعه

```bash
npm run tauri dev
```
فقط رابط کاربری در مرورگر (با backend شبیه‌سازی‌شده، بدون اتصال واقعی):
```bash
npm run dev
```
سپس `http://localhost:1420` را باز کنید.

## ۴. تست‌ها

```bash
cargo test -p pulseterm-core
```
- ۷۰ تست: رمزنگاری (Argon2id / AES-GCM / دستکاری / AAD)، گاوصندوق، Export/Import (بکاپ رمزنگاری‌شده، JSON/CSV، MobaXterm، ssh_config، PuTTY)، Merge/Replace، Telnet، سانسور لاگ، AutoLogin.

```bash
cargo test -p pulseterm
```
- تست‌های backend تاوری (ترتیب الگوریتم‌های legacy، تشخیص حلقهٔ Jump Host، …).

```bash
npm test
```
- تست‌های فرانت‌اند: Syntax Highlighting، جستجو، درخت/Drag&Drop، انتخاب چندتایی، تشخیص exit، ماکروها.

## ۵. ساخت فایل نصبی

### ویندوز → `.exe` و `.msi` (دو نسخه)

| نسخه | دستور | WebView2 | کاربرد |
|---|---|---|---|
| **Online** (حدود ۵ مگابایت) | `npm run build:win` | bootstrapper داخل نصاب است؛ فقط وقتی WebView2 روی سیستم نباشد آن را از اینترنت نصب می‌کند | سیستم‌های معمولی |
| **Offline** (حدود ۲۹۰ مگابایت) | `npm run build:win:offline` | نصاب کامل WebView2 داخل بسته است | **شبکه‌های ایزوله و صنعتی (OT)**، ویندوز Server/LTSC بدون اینترنت |

```bash
npm run build:win
```
```bash
npm run build:win:offline
```
خروجی‌ها با پسوند نسخه در پوشهٔ `release/` کپی می‌شوند و `SHA256SUMS.txt` برای بررسی سلامت فایل‌ها به‌روز می‌شود:
```
release/PulseTerm_0.1.0_x64-setup-online.exe
release/PulseTerm_0.1.0_x64_en-US-online.msi
release/PulseTerm_0.1.0_x64-setup-offline.exe
release/PulseTerm_0.1.0_x64_en-US-offline.msi
release/SHA256SUMS.txt
```

**حالت نصب:**
- **NSIS** (`installMode: both`): انتخاب بین «فقط کاربر جاری» (بدون Admin) و «همهٔ کاربران» (در Program Files)، با انتخاب زبان English یا فارسی.
- **MSI:** نصب per-machine؛ برای پخش سازمانی با GPO / Intune / SCCM مناسب است.

نصب بی‌صدا:
```bash
PulseTerm_0.1.0_x64-setup-offline.exe /S
```
```bash
PulseTerm_0.1.0_x64-setup-offline.exe /S /ALLUSERS
```
```bash
msiexec /i PulseTerm_0.1.0_x64_en-US-offline.msi /qn
```

### لینوکس → `.AppImage` و `.deb` (و `.rpm`)
```bash
npm run tauri build -- --bundles appimage,deb,rpm
```
```
target/release/bundle/appimage/PulseTerm_0.1.0_amd64.AppImage
target/release/bundle/deb/PulseTerm_0.1.0_amd64.deb
target/release/bundle/rpm/PulseTerm-0.1.0-1.x86_64.rpm
```
نصب:
```bash
sudo apt install ./target/release/bundle/deb/PulseTerm_0.1.0_amd64.deb
```
```bash
chmod +x PulseTerm_0.1.0_amd64.AppImage
```

### بیلد رسمی با GitHub Actions (بدون نیاز به Admin روی سیستم خودتان)
فایل [.github/workflows/release.yml](../.github/workflows/release.yml) این مراحل را دارد:
1. **تست:** core در Rust، Vitest و tsc.
2. **ویندوز:** بیلد با MSVC در دو نسخهٔ online و offline، به‌همراه اجرای تست‌های backend روی MSVC.
3. **لینوکس:** ساخت deb، AppImage و rpm.
4. **انتشار:** با push یک tag مثل `v0.1.0`، یک Draft Release با همهٔ فایل‌ها و `SHA256SUMS.txt` ساخته می‌شود. اجرای دستی هم از تب Actions ممکن است (workflow_dispatch).

## ۶. امضای دیجیتال (Authenticode)
- **سازوکار:** همهٔ exe/msi ها از `src-tauri/scripts/sign.ps1` عبور می‌کنند (`bundle.windows.signCommand`). اگر امضا پیکربندی نشده باشد، اسکریپت کاری نمی‌کند و بیلد بدون امضا ادامه می‌یابد.
- **روی سیستم خودتان:** یکی از دو روش زیر را قبل از بیلد تنظیم کنید:
```bash
$env:PULSETERM_SIGN_THUMBPRINT = "<SHA1 thumbprint گواهی در Certificate Store>"
```
```bash
$env:PULSETERM_SIGN_PFX = "C:\certs\pulseterm.pfx"; $env:PULSETERM_SIGN_PFX_PASSWORD = "..."
```
- **در CI:** secretهای `WINDOWS_CERT_PFX_BASE64` و `WINDOWS_CERT_PASSWORD` را در مخزن تعریف کنید.
- **SmartScreen:** گواهی EV بلافاصله اعتبار SmartScreen می‌گیرد. گواهی OV به‌مرور و با تعداد دانلودها اعتبار پیدا می‌کند. Azure Trusted Signing جایگزین ارزان‌تری است.
- **لینوکس:** بسته‌های `.deb` را می‌توانید با `dpkg-sig` امضا کنید.

## ۷. محل ذخیرهٔ داده‌ها
| سیستم‌عامل | مسیر |
|---|---|
| Windows | `%APPDATA%\app.pulseterm.desktop\` |
| Linux | `~/.local/share/app.pulseterm.desktop/` |

فایل‌ها: `vault.json` (کاملاً رمزنگاری‌شده)، `settings.json` (فقط تنظیمات غیرحساس)، پوشهٔ `logs/` (لاگ نشست‌ها با رمزهای سانسورشده).

## ۸. نکته دربارهٔ toolchain گنو (MinGW) در ویندوز
بیلد رسمی ویندوز با **MSVC** است. بیلد MinGW فقط برای توسعه روی سیستم‌های بدون Admin در نظر گرفته شده است. در آن حالت `WebView2Loader.dll` باید کنار exe باشد (نصاب‌ها آن را خودکار می‌گذارند). اگر از `x86_64-pc-windows-gnu` استفاده می‌کنید:
- WinLibs نسخهٔ **MSVCRT** را نصب کنید، نه UCRT. Rust گنو با msvcrt لینک می‌شود و ترکیب آن با کد C کامپایل‌شده با UCRT (مثل `ring`) هنگام اجرا خطای `STATUS_ENTRYPOINT_NOT_FOUND` می‌دهد.
- `crate-type` کتابخانه عمداً فقط `rlib` است. نوع `cdylib` (که فقط برای موبایل لازم است) از سقف ۶۵۵۳۵ export در لینکر MinGW بیشتر می‌شود.
