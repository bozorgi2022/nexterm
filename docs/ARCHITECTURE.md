# PulseTerm — معماری، ساختار فایل‌ها و طراحی امنیتی

> این سند خلاصهٔ معماری است. راهنمای بیلد در [BUILD.md](BUILD.md) و نمای کلی در [README](../README.md) آمده است.

## ۱. نمای کلی معماری

```
┌──────────────────────────── WebView (React + TS + Tailwind + xterm.js) ───────────────────────────┐
│ HomeScreen │ Sidebar (tree/search/filter/multi-select/edit-mode) │ PillTabs │ TerminalGrid (1/2/4) │
│ MultiExecBar │ QuickCommands │ SftpPanel │ Vault/Credential/Import/Export/KnownHosts dialogs       │
│                     zustand store  ──  lib/ipc.ts (invoke + Channel)  ── mock backend (browser dev) │
└───────────────────────────────────────────────┬───────────────────────────────────────────────────┘
                         Tauri v2 IPC (commands + ipc::Channel stream + events)
┌───────────────────────────────────────────────┴───────────────────────────────────────────────────┐
│ src-tauri (crate «pulseterm»)                                                                       │
│  commands/*  ── state.rs (AppState: Store, connections, pending prompts, activity/auto-lock)        │
│  ssh.rs (russh: algorithms, TOFU, auth chain, ProxyJump) │ telnet_conn.rs │ sftp.rs (russh-sftp)    │
│  keychain.rs (Windows Credential Manager / Secret Service) │ probe.rs (TCP reachability)            │
└───────────────────────────────────────────────┬───────────────────────────────────────────────────┘
┌───────────────────────────────────────────────┴───────────────────────────────────────────────────┐
│ crates/pulseterm-core  (Rust خالص، بدون وابستگی به Tauri — تمام تست‌های واحد اینجاست)               │
│  crypto.rs (Argon2id + AES-256-GCM) │ vault.rs │ store.rs │ model.rs │ known_hosts.rs               │
│  backup.rs (.pulseterm) │ merge.rs (Merge/Replace + preview) │ import/{mobaxterm,ssh_config,putty,  │
│  csvjson}.rs │ redact.rs + transcript.rs │ telnet.rs (IAC/NAWS) │ autologin.rs (PTY login) │ utf8.rs │
└───────────────────────────────────────────────────────────────────────────────────────────────────┘
```

اصل طراحی: **هر منطقی که قابل تست بدون شبکه/GUI است در `pulseterm-core` قرار دارد**؛ لایهٔ Tauri فقط سیم‌کشی I/O است.
رازها (پسورد/کلید) هرگز به‌جز هنگام ورود توسط کاربر به WebView فرستاده نمی‌شوند؛ کپی رمز هم مستقیم در Rust روی کلیپ‌بورد نوشته می‌شود.

## ۲. ساختار فایل‌ها

```
ssh-portal/
├─ Cargo.toml                      # cargo workspace (core + src-tauri)
├─ package.json, vite.config.ts, tailwind.config.js, tsconfig.json, index.html
├─ docs/ARCHITECTURE.md, docs/BUILD.md
├─ crates/pulseterm-core/
│  ├─ src/{lib,error,crypto,secret,vault,store,model,known_hosts,backup,merge,
│  │      redact,transcript,telnet,autologin,utf8}.rs
│  ├─ src/import/{mod,mobaxterm,ssh_config,putty,csvjson}.rs
│  └─ tests/{vault_roundtrip,backup_import}.rs
├─ src-tauri/
│  ├─ Cargo.toml, build.rs, tauri.conf.json, capabilities/default.json, icons/
│  └─ src/{main,lib,state,error,ssh,telnet_conn,sftp,keychain,probe,connection}.rs
│     src/commands/{mod,vault,workspace,io,terminal,sftp}.rs
└─ src/                            # React
   ├─ main.tsx, App.tsx, index.css, types.ts
   ├─ lib/{ipc,mockBackend,highlight,search,macros,tree,selection,exitDetect}.ts (+ *.test.ts)
   ├─ store/useApp.ts
   └─ components/{Toolbar,HomeScreen,TabBar,TerminalGrid,TerminalView,MultiExecBar,QuickCommands,
                  SftpPanel,DeviceIcon,StatusDot,Modal}.tsx
      components/sidebar/{Sidebar,SessionTree,SessionEditor}.tsx
      components/dialogs/{VaultGate,CredentialManager,ImportExportDialog,HostKeyDialog,AuthPromptDialog,
                          KnownHostsDialog,SettingsDialog,MacroEditor}.tsx
```

## ۳. جریان اتصال SSH

1. UI `open_terminal(sessionId, cols, rows, channel)` را صدا می‌زند؛ یک `connId` برمی‌گردد و خروجی از طریق `ipc::Channel` استریم می‌شود (کارآمدتر از event).
2. اگر `jump_host_id` تعریف شده باشد، زنجیره (حداکثر ۵ پرش) به‌صورت بازگشتی وصل می‌شود و هدف از طریق `direct-tcpip` + `connect_stream` باز می‌شود (معادل `ProxyJump`).
3. **الگوریتم‌ها:** لیست مدرن (`mlkem768x25519`, `curve25519-sha256`, `chacha20-poly1305`, `aes256-gcm`, `ssh-ed25519`, `rsa-sha2-512` …). با گزینهٔ «Legacy» (پیش‌فرض برای سوئیچ/روتر) در انتهای لیست اضافه می‌شوند: `diffie-hellman-group14-sha1`, `group1-sha1`, `ssh-rsa`, `aes128/256-cbc`, `3des-cbc`, `hmac-sha1`. چون مذاکره بر اساس ترتیب ترجیح کلاینت است، سرور مدرن هرگز به الگوریتم ضعیف تنزل نمی‌کند.
4. **TOFU:** اثرانگشت `SHA256` کلید میزبان با `known_hosts` داخل گاوصندوق مقایسه می‌شود:
   `Trusted` → ادامه، `Unknown` → دیالوگ تأیید اولین اتصال، `Changed` → دیالوگ قرمز هشدار MITM با اثرانگشت قدیم/جدید (پیش‌فرض رد).
5. **زنجیرهٔ احراز هویت:** `Password` (با fallback به keyboard-interactive که بسیاری از سوئیچ‌ها لازم دارند)، `PublicKey` (PEM/OpenSSH با passphrase)، `KeyboardInteractive` (پاسخ خودکار با رمز ذخیره‌شده یا دیالوگ)، `PtyInteractive` (auth=`none` یا password و سپس ورود داخل شل با `AutoLogin` که `Username:`/`Password:` را تشخیص می‌دهد — برای KT-NOS و تجهیزات صنعتی).
6. بسته شدن کانال (`exit`/`logout`/`quit`/`Ctrl+D`) → رویداد `closed` با `exitStatus` → UI تب را خودکار می‌بندد. قطع غیرعادی، تب را با پیام «Reconnect» نگه می‌دارد.

Telnet: پارسر کامل IAC در core (`WILL/WONT/DO/DONT`, `NAWS`, `TTYPE`, `SGA`, `ECHO`, escape `0xFF`) + AutoLogin.

## ۴. طراحی امنیتی گاوصندوق (Vault)

### سلسله‌مراتب کلید
```
Master Password ──Argon2id(salt 16B, m=64MiB, t=3, p=4)──► KEK (32B)
KEK ──AES-256-GCM(nonce تصادفی)──► wrapped DEK            (تغییر Master فقط DEK را دوباره wrap می‌کند)
DEK (32B تصادفی از OS CSPRNG) ──AES-256-GCM(nonce 96-bit تصادفی برای هر رکورد، در هر بار نوشتن نو)──► records
```
- **AAD** هر رکورد = `pulseterm-vault|v1|<record-id>|<kind>` ⇒ جابجا کردن/کپی ciphertext بین رکوردها تشخیص داده می‌شود.
- رکوردها: `workspace` (فولدرها/هاست‌ها/ماکروها)، `known_hosts`، `cred:<uuid>` (هر Credential جدا).
  ⇒ **حتی IP و نام هاست‌ها هم روی دیسک رمزنگاری‌شده‌اند**. تنها فایل متن ساده `settings.json` است (زمان auto-lock، فعال بودن keychain، تم) که هیچ داده حساسی ندارد.
- رکورد `check` با DEK رمز شده تا باز شدن صحیح (مثلاً از keychain) تأیید شود؛ رمز اشتباه = خطای GCM tag ⇒ `InvalidPassword` (بدون نشت اطلاعات).
- پارامترهای KDF در فایل ذخیره و هنگام بارگذاری با حد پایین/بالا اعتبارسنجی می‌شوند (ضد downgrade و ضد DoS برای فایل‌های بکاپ مخرب).
- نوشتن فایل **اتمیک** است (`vault.json.tmp` → rename).

### حافظه و چرخهٔ عمر
- DEK/KEK در `Zeroizing<[u8;32]>`؛ رازها در نوع `Secret` که `Debug` را سانسور و در `Drop` حافظه را zeroize می‌کند؛ plaintextهای رمزگشایی‌شده هم `Zeroizing<Vec<u8>>` هستند.
- **Auto-lock:** UI هر فعالیت را (throttled) به `touch_activity` گزارش می‌دهد؛ تسک پس‌زمینه پس از N دقیقه بی‌فعالی `lock()` می‌کند (DEK drop و zeroize) و رویداد `vault-locked` می‌فرستد. اتصال‌های باز قطع نمی‌شوند ولی اتصال جدید نیاز به باز کردن دارد.
- **کلیپ‌بورد:** `credential_copy_secret` رمز را در Rust روی کلیپ‌بورد می‌گذارد و پس از ۲۰ ثانیه (قابل تنظیم) اگر محتوا تغییر نکرده باشد پاک می‌کند. راز هیچ‌وقت به JS نمی‌رسد.
- **OS Keychain (اختیاری):** DEK در Windows Credential Manager / Linux Secret Service (سرویس `PulseTerm`) ذخیره می‌شود تا بازگشایی سریع بدون Master ممکن باشد. محافظت آن به نشست کاربر سیستم‌عامل واگذار شده و قابل غیرفعال‌سازی است (با غیرفعال‌سازی، ورودی keychain حذف می‌شود).

### Credential Profile
هر Session فقط `credential_id` دارد. Credential مشترک (`shared=true`) برای گروهی از دستگاه‌ها استفاده می‌شود؛ رمزی که در فرم هاست وارد شود یک Credential خصوصی (`shared=false`) می‌سازد. UI فقط `CredentialMeta` (بدون راز) می‌بیند.

### لاگ نشست (Transcript)
خروجی بدون ANSI، خط‌به‌خط، با `Redactor` سانسور می‌شود: (۱) جایگزینی دقیق رازهای همان نشست، (۲) الگوهای `password|secret|key-string|community|pre-shared-key|psk …` (Cisco/NX-OS/MikroTik/Linux) با `********`.

## ۴.۱ اتوماسیون (Auto-Enable، Bulk Run، بکاپ کانفیگ)

```
core/prompt.rs      تشخیص prompt (#, >, $, [admin@MikroTik] >) و pager (--More--)
core/autoenable.rs  ماشین حالت enable تعاملی: WaitPrompt → WaitPassword → WaitResult → Done|Aborted
core/capture.rs     ماشین حالت بدون I/O برای اجرای headless:
                    Learn(prompt + 400ms idle) → [enable] → [terminal length 0] → cmd₁ … cmdₙ → Done
                    feed(text, ms) / tick(ms) → Send | Done{results, warnings} | Fail
core/diff.rs        Myers O((N+M)·D) با حذف prefix/suffix مشترک
core/configs.rs     normalize (حذف خطوط متغیر) + fingerprint + ConfigIndex
core/store.rs       save_config: dedupe با fingerprint، آمار +/− نسبت به نسخهٔ قبل، prune به N نسخه
src-tauri/automation.rs  capture روی SSH (کانال PTY) یا Telnet، Semaphore(8)، run_backups، bulk_run
src-tauri/serial_conn.rs serialport + thread خواندن blocking → حلقهٔ async
```
- **حالت بدون حضور کاربر** (`Connection.interactive = false`) برای بکاپ زمان‌بندی‌شده: کلید هاست Unknown/Changed یا رمز ذخیره‌نشده باعث **شکست** می‌شود، نه نمایش prompt.
- بکاپ‌ها رکوردهای `cfg:<id>` (نوع `config`) به‌همراه یک `config_index` داخل همان گاوصندوق AES-GCM هستند.
- محافظ دستورات خطرناک در فرانت‌اند (`lib/guard.ts`) پیاده شده است. `scanInput` ویرایش خط را شبیه‌سازی می‌کند و فقط Enter را نگه می‌دارد. متن تایپ‌شده ارسال می‌شود و Cancel آن را با Ctrl+U پاک می‌کند.

## ۵. Export / Import

| فرمت | توضیح |
|---|---|
| `.pulseterm` | JSON envelope: `{format, version, include_secrets, kdf{argon2id,salt}, sealed{nonce,ct}}`. payload = workspace + (اختیاری) credentials + known_hosts. AAD = هدر کانونیکال ⇒ دستکاری هدر (مثلاً پایین آوردن KDF) تشخیص داده می‌شود. رمز فایل مستقل از Master است (حداقل ۸ کاراکتر). |
| JSON / CSV ساده | فقط ساختار (فولدر/هاست/ماکرو) — هرگز رمز ندارد. |
| MobaXterm `.mxtsessions` | INI با `[Bookmarks_N]`, `SubRep=` (مسیر فولدر), `name=#109#0%host%port%user…` (109=SSH, 98=Telnet). |
| `~/.ssh/config` | بلوک‌های `Host` (بدون wildcard)، `HostName`, `Port`, `User`, `ProxyJump` (به Jump Host تبدیل می‌شود). |
| PuTTY | فایل `.reg` (UTF-16LE یا UTF-8) از `HKCU\Software\SimonTatham\PuTTY\Sessions`. |

Import دو مرحله‌ای است: `import_preview` فایل را پارس و یک **پیش‌نمایش** (تعداد جدید/به‌روزرسانی/بدون تغییر + لیست) برمی‌گرداند و نتیجه را با یک token در حافظه نگه می‌دارد؛ `import_apply(token, merge|replace)` آن را اعمال می‌کند.
در Merge، فولدرها با «مسیر نام» و هاست‌ها با `id` یا `(protocol, host, port, username)` تطبیق داده می‌شوند.
