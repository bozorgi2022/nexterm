# NexTerm

نرم‌افزار دسکتاپ مدرن و قدرتمند کراس‌پلتفرم (Linux / Windows) برای **SSH، Telnet، SFTP و کنسول سریال** به سرورهای لینوکس، Cisco IOS / NX-OS، سوئیچ‌های صنعتی KT-NOS، میکروتیک و روتر/فایروال‌ها؛ همراه با گاوصندوق رمزنگاری‌شدهٔ AES-256-GCM و تأیید هویت دو مرحله‌ای (2FA).

**Stack:** Tauri v2 (Rust) · React 18 + TypeScript · Tailwind CSS · xterm.js · russh 0.54 · AES-256-GCM + Argon2id · TOTP (RFC 6238)

- 📐 معماری، ساختار فایل‌ها و طراحی امنیتی: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 🛠 راهنمای بیلد و ساخت `.exe` / `.msi` / `.AppImage` / `.deb`: [docs/BUILD.md](docs/BUILD.md)

## نصب و راه‌اندازی سریع (Installation)

### 🐧 نصب تک‌خطی در لینوکس (Linux One-line Install)
برای نصب خودکار روی تمامی توزیع‌های لینوکس (Ubuntu، Debian، Fedora، CentOS، Arch، Manjaro و...)، کافیست دستور زیر را در ترمینال اجرا کنید:

```bash
curl -fsSL https://raw.githubusercontent.com/bozorgi2022/nexterm/main/install.sh | bash
```

یا با استفاده از `wget`:
```bash
wget -qO- https://raw.githubusercontent.com/bozorgi2022/nexterm/main/install.sh | bash
```
> این اسکریپت نوع توزیع لینوکس را به‌صورت خودکار تشخیص داده و بسته مناسب (`.deb` یا `.rpm` یا `.AppImage` یونیورسال) را به همراه شرت‌کات استاندارد منوی دسکتاپ و آیکون با کیفیت نصب می‌کند.

---

### 📦 دانلود فایل‌های نصاب و اجرایی (Releases)

تمامی نسخه‌های کامپایل‌شده از صفحه رسمی [Releases در گیت‌هاب](https://github.com/bozorgi2022/nexterm/releases/latest) قابل دریافت هستند:

| سیستم‌عامل | فرمت بسته | توضیحات | لینک دانلود |
|---|---|---|---|
| **Windows** | `.exe` (NSIS Setup) | فایل اجرایی و نصاب استاندارد ۶۴ بیتی ویندوز | [دانلود NexTerm Setup (.exe)](https://github.com/bozorgi2022/nexterm/releases/latest) |
| **Windows** | `.msi` (MSI Installer) | نصاب سازمانی ویندوز (سازگار با AD / GPO) | [دانلود NexTerm MSI (.msi)](https://github.com/bozorgi2022/nexterm/releases/latest) |
| **Linux** | `.deb` (Debian / Ubuntu) | بسته نصبی برای دبیان، اوبونتو، مینت و کالی | [دانلود NexTerm (.deb)](https://github.com/bozorgi2022/nexterm/releases/latest) |
| **Linux** | `.rpm` (Fedora / RHEL) | بسته نصبی برای فدورا، ردهت، راکی و Alma | [دانلود NexTerm (.rpm)](https://github.com/bozorgi2022/nexterm/releases/latest) |
| **Linux** | `.AppImage` (Universal) | اجرای پرتابل و مستقیم بدون نیاز به نصب روی تمام توزیع‌ها | [دانلود NexTerm (.AppImage)](https://github.com/bozorgi2022/nexterm/releases/latest) |

## ویژگی‌های شاخص نسخه NexTerm

1. **طراحی بصری نوین و تم‌های شیشه‌ای (Glassmorphism & Gradient Themes):**
   - پوسته جدید NexTerm با رنگ‌بندی‌های چشم‌نواز Dark و Light (Glass Nebula, Glass Aurora, Glass Frost, Glass Opal, Nord, Monokai, Dracula, Amber CRT).
   - کنتراست بالا و اصلاح خوانایی متون ترمینال در پوسته‌های لایت.
   - آیکون اختصاصی و نشان تجاری NexTerm برای دسکتاپ لینوکس و تسک‌بار.

2. **تأیید هویت دو مرحله‌ای (2FA Google Authenticator):**
   - پیاده‌سازی کامل استاندارد RFC 6238 TOTP بر پایه Web Crypto API بدون نیاز به ارتباط اینترنتی.
   - امکان فعال‌سازی، دریافت کلید Base32 و اعتبارسنجی کد ۶ رقمی در منوی تنظیمات.
   - گیت امنیتی در صفحه بازگشایی گاوصندوق هنگام فعال بودن 2FA.

3. **فرم ایجاد نشست ساده‌تر (Quick Setup) و ذخیره هوشمند رمز:**
   - تفکیک فرم نشست به دو بخش «راه‌اندازی سریع» (Quick Setup) و «تنظیمات پیشرفته» (Advanced Settings).
   - گزینهٔ هوشمند: `[✓] ذخیره رمز در صندوق رمزها جهت لاگین خودکار`. در صورت تیک زدن، مشخصات مستقیماً در گاوصندوق رمزنگاری‌شده ذخیره می‌شود و دفعات بعد لاگین به‌صورت خودکار و مستقیم انجام می‌گردد.

4. **مرکز جامع پشتیبان‌گیری و بازیابی (Backup & Disaster Recovery Center):**
   - **بکاپ کانفیگ تجهیزات و مقایسه (Diff):** مدیریت نسخه‌های پشتیبان سیسکو، میکروتیک و تجهیزات صنعتی، مقایسه گرافیکی خطوط اضافه و کم شده (Myers Diff)، جمع‌کردن خطوط یکسان و خروجی مستقیم فایل `.cfg`.
   - **پشتیبان‌گیری کامل از گاوصندوق و محیط کار:** ایجاد خروجی پشتیبان رمزنگاری‌شده `.nexterm` با رمز مستقل AES-256-GCM جهت مهاجرت به سیستم جدید، به همراه خروجی‌های باز JSON و CSV.

5. **پشتیبانی کامل و همه‌جانبه از زبان فارسی (Farsi UI):**
   - ترجمه دقیق تمامی دیالوگ‌ها، پنجره‌های افزودن نشست، ویرایش پوشه‌ها، مدیریت کلیدهای سرور (TOFU)، مرکز بکاپ و تنظیمات برنامه.

6. **نوار وضعیت بلادرنگ نشست‌ها (Live Session Status Bar):**
   - نمایش خودکار در پایین ترمینال هنگام برقراری اتصال به سرور یا دستگاه شبکه.
   - مانیتورینگ زنده مصرف رم (RAM)، هارد دیسک (Disk)، پردازنده (CPU Usage)، مدت زمان آپ‌تایم (Uptime)، کاربران متصل (Logged Users).
   - سرعت زنده دریافت و ارسال داده‌ها (Live Upload / Live Download) به همراه نشانگرهای نوری فعالیت پکت‌ها و آیکون نوع سیستم‌عامل (Linux Tux, Cisco, MikroTik, Industrial KT-NOS).

7. **درباره نرم‌افزار و مجوز (About & MIT License):**
   - **طراح و توسعه‌دهنده:** علی بزرگی (Ali Bozorgi)
   - **مجوز نرم‌افزار:** MIT License (آزاد، متن‌باز و رایگان برای استفاده‌های شخصی، دانشگاهی و تجاری).


## شروع سریع
```bash
npm install
```
```bash
npm run tauri dev
```
```bash
npm run tauri build
```

## امکانات

| بخش | پیاده‌سازی |
|---|---|
| پروتکل‌ها | SSHv2 (russh)، Telnet (پارسر کامل IAC/NAWS/TTYPE)، SFTP روی همان اتصال SSH، **کنسول سریال** (COM / ttyUSB، baud / 8N1 / flow control قابل تنظیم، لیست خودکار پورت‌ها) |
| الگوریتم‌ها | مدرن: `curve25519`، `chacha20-poly1305`، `aes-gcm`، `ed25519`، `rsa-sha2-*`، `ETM MACs` · Legacy (برای هر هاست قابل فعال‌سازی): `dh-group14/1-sha1`، `dh-gex-sha1`، `ssh-rsa`، `aes-cbc`، `3des-cbc`، `hmac-sha1` |
| احراز هویت | Password (با fallback به keyboard-interactive)، Private Key + passphrase، Keyboard-Interactive، **PTY-interactive** (auth=none یا password و سپس ورود خودکار داخل شل؛ مناسب KT-NOS و تجهیزات صنعتی) |
| Jump Host | زنجیرهٔ ProxyJump تا ۵ پرش با `direct-tcpip` و تشخیص حلقه |
| TOFU | اثرانگشت SHA256، دیالوگ اولین اتصال، هشدار قرمز تغییر کلید (MITM) با تأیید تایپی، مدیریت کلیدهای مورد اعتماد |
| سایدبار | درخت فولدر/زیرفولدر (پیش‌فرض بسته)، جستجو (IP، نام، فولدر، توضیحات، تگ، نوع)، فیلتر دسته و آنلاین/آفلاین (TCP probe)، آیکون بر اساس نوع، فرمت `IP (توضیحات / واحد / طبقه / نقش)`، نقطهٔ وضعیت زنده |
| انتخاب چندتایی | چک‌باکس، Ctrl+Click، Shift+Click، Ctrl+A، انتخاب کل فولدر، Enter = اتصال هم‌زمان |
| حالت ویرایش | قفل به‌صورت پیش‌فرض؛ Drag & Drop نشست‌ها/فولدرها، ↑/↓ برای فولدرها، خروج با Done یا Esc |
| تب‌ها | قرص‌های چندردیفه بدون اسکرول افقی، بستن با کلیک وسط، بستن خودکار پس از `exit`/`logout`/`quit`/Ctrl+D |
| ترمینال | تقسیم ۱ / ۲ عمودی / ۲ افقی / ۴ (2×2)، MultiExec با Exclude برای هر ترمینال، Syntax Highlighting زنده (IP، MAC، اینترفیس، up/down، خطا، syslog سیسکو)، واترمارک، ماکروها به تفکیک سیستم‌عامل، پنل SFTP، لاگ نشست با سانسور خودکار رمزها |
| گاوصندوق | Argon2id → KEK → AES-256-GCM(DEK) → رکوردها با nonce یکتا و AAD؛ **بدون هیچ متن ساده روی دیسک (حتی IPها)**؛ قفل خودکار، zeroize، پاک شدن خودکار کلیپ‌بورد، OS Keychain اختیاری، Credential Profile |
| Export | `.pulseterm` (Argon2id + AES-256-GCM با رمز مستقل؛ رمزها اختیاری)، JSON و CSV فقط ساختار |
| Import | بکاپ PulseTerm (Merge/Replace با پیش‌نمایش)، MobaXterm `.mxtsessions`، `~/.ssh/config` (با ProxyJump و IdentityFile)، PuTTY `.reg` (شامل نشست‌های Serial)، CSV/JSON |
| Auto-Enable | در prompt حالت کاربر (`switch>`)، دستور `enable` و Enable secret ذخیره‌شده در Credential را یک بار ارسال می‌کند. رمز ردشده هرگز دوباره امتحان نمی‌شود. برای IOS / NX-OS / KT-NOS / Generic؛ میکروتیک مستثناست. |
| محافظ دستورات خطرناک | Enter را برای `reload`، `write erase`، `erase/delete flash`، `format`، `no router/vlan/interface`، `shutdown`، `clear ip bgp`، `/system reboot\|reset-configuration`، `rm -rf`، `mkfs`، `dd of=/dev`، `iptables -F`، `systemctl stop sshd` و موارد مشابه نگه می‌دارد تا تأیید شود. لیست ترمینال‌های مقصد نمایش داده می‌شود و Cancel خط را با Ctrl+U پاک می‌کند. حالت‌ها: فقط MultiExec (پیش‌فرض) / همیشه / خاموش. شامل ماکروها و Paste هم می‌شود. |
| اجرای گروهی (Bulk Run) | چند دستور روی N دستگاه (۸ هم‌زمان) از طریق SSH یا Telnet، با تشخیص prompt، خاموش کردن pager، رد کردن `--More--` و enable خودکار. جدول وضعیت و زمان، خروجی هر دستور، جستجو در خروجی‌ها، خروجی CSV و تأیید برای دستورات خطرناک. |
| احراز هویت هوشمند | ابتدا با روش `none` فهرست روش‌های مجاز سرور گرفته می‌شود، پس روی AAA/TACACS تلاش ناموفقی هدر نمی‌رود. در صورت رمز اشتباه تا ۳ بار دوباره پرسیده می‌شود. نام کاربری و رمز در یک پنجره گرفته می‌شوند. هرگز نام کاربری خالی ارسال نمی‌شود. |
| پروفایل الگوریتم SSH | Modern (فقط مدرن) / Compatible (اول مدرن، بعد legacy) / Legacy (اول legacy، برای تجهیزات قدیمی). داده‌های قدیمی خودکار از گزینهٔ «Legacy» قبلی منتقل می‌شوند. |
| رمز پیش‌فرض فولدر | هر فولدر می‌تواند یک Credential پیش‌فرض داشته باشد. نشست‌های داخل آن و زیرفولدرها، اگر رمز اختصاصی نداشته باشند، از نزدیک‌ترین فولدر به ارث می‌برند. این برای SSH، Telnet، Serial، Bulk Run و بکاپ یکسان عمل می‌کند. رنگ فولدر هم قابل انتخاب است. |
| کلید هاست | Randomart به سبک OpenSSH (بایت‌به‌بایت با خروجی `ssh-keygen -lv` تست شده) و گزینهٔ «Trust once» برای اتصال بدون ذخیرهٔ کلید. |
| نشست‌های اخیر و زبان | فهرست «نشست‌های اخیر» در صفحهٔ اصلی. دکمهٔ تغییر زبان رابط بین فارسی و انگلیسی در نوار بالا. دسترسی فایل‌ها در لینوکس `0600` است. |
| بکاپ کانفیگ + Diff | `show running-config` یا `/export` به‌صورت دستی یا زمان‌بندی‌شده (هر N ساعت). نسخه‌ها **رمزنگاری‌شده داخل گاوصندوق** ذخیره می‌شوند. خطوط متغیر (timestamp، byte count، ntp clock-period، هدر RouterOS) نادیده گرفته می‌شوند تا نسخهٔ تکراری ساخته نشود. حداکثر N نسخه برای هر دستگاه نگه داشته می‌شود. Diff از نوع Myers است با جمع شدن خطوط بدون تغییر. اجرای زمان‌بندی‌شده بدون حضور کاربر است: کلید هاست تأییدنشده یا رمز ذخیره‌نشده باعث رد شدن دستگاه می‌شود، نه نمایش prompt. |

## وضعیت تست‌ها

| مجموعه | نتیجه |
|---|---|
| `cargo test -p pulseterm-core` | ✅ ۹۲ تست (۸۹ unit + ۳ integration): رمزنگاری، گاوصندوق، Export/Import، Telnet، سانسور، **Auto-Enable، موتور Capture، Diff، بکاپ کانفیگ، Serial** |
| `cargo check -p pulseterm --tests` (backend تاوری، SSH، Serial، Bulk، Backup) | ✅ بدون خطا و هشدار |
| `npm test` (Vitest) | ✅ ۲۱ تست (شامل محافظ، ارث‌بری رمز فولدر، نشست‌های اخیر و کامل بودن ترجمه) |
| `tsc` + `vite build` | ✅ |
| UI در مرورگر با mock backend | ✅ گاوصندوق، درخت، انتخاب چندتایی، TOFU/MITM، گرید 2×2، MultiExec + Exclude، highlighting، SFTP، بستن خودکار تب، **Auto-Enable، کنسول سریال، محافظ دستورات + Cancel، Bulk Run، بکاپ و Diff** |

## محدودیت‌های شناخته‌شده
- اتصال واقعی به تجهیزات (Cisco / KT-NOS / MikroTik) و ساخت نصاب‌ها در محیط توسعهٔ فعلی اجرا نشده‌اند. backend کامپایل شده ولی باید روی ویندوز با MSVC و روی لینوکس تست میدانی شود.
- کلیدهای PuTTY `.ppk` پشتیبانی نمی‌شوند؛ آن‌ها را با PuTTYgen به فرمت OpenSSH تبدیل کنید.
- russh 0.54 هنوز `mlkem768x25519-sha256` (KEX پساکوانتومی) را ندارد.
- نشست‌های RDP، VNC و FTP در import نادیده گرفته می‌شوند و در گزارش هشدار می‌آیند. Serial از MobaXterm هنوز import نمی‌شود؛ از PuTTY import می‌شود.
- محافظ دستورات خطرناک فقط چیزی را که تایپ یا paste می‌شود می‌بیند. دستوری که با کلید ↑ از history فراخوانی شود قابل تشخیص نیست.
- Bulk Run و بکاپ روی نشست‌های Serial کار نمی‌کنند. بکاپ‌های کانفیگ داخل فایل `.pulseterm` export نمی‌شوند.
