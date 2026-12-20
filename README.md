# WinSweep Driver Studio

Windows 11 DriverStore cleaner, orphaned CLSID/COM registry cleaner, update manager, restore point toolkit, and maintenance studio.

## GitHub'dan İndirme (Temiz & Şeffaf Paketler)

Bu depo push edildiğinde **GitHub Actions** otomatik olarak Windows 11 için derler:

1. Bu uygulamayı **GitHub** panelinden kendi GitHub deponuza gönderin.
2. GitHub'da deponuzun **Actions** sekmesini açın.
3. **Build Windows 11 EXE** iş akışı tamamlandığında **Artifacts** bölümünden **`WinSweep-Driver-Studio-Windows`** paketini indirin:
   - **`WinSweep-Driver-Studio-Win64.zip`** → Önerilen şeffaf klasör paketi (`%TEMP%` açıcı içermez; klasörü çıkarıp doğrudan çalıştırabilirsiniz)
   - **`WinSweep-Driver-Studio-Setup.exe`** → Kullanıcı bazlı kurulum dosyası
   - **`SHA256SUMS.txt`** → Dosya bütünlük doğrulama özetleri

## İsteğe Bağlı Windows Authenticode Dijital İmzalama

GitHub deponuzda **Settings → Secrets and variables → Actions** altına aşağıdaki gizli değişkenleri eklerseniz `.exe` çıktıları otomatik olarak SHA-256 zaman damgasıyla imzalanır ve `Get-AuthenticodeSignature` ile doğrulanır:

- `WINDOWS_CERT_PFX_BASE64` → Base64 kodlanmış `.pfx` kod imzalama sertifikası
- `WINDOWS_CERT_PASSWORD` → Sertifika parolası
- `WINDOWS_TIMESTAMP_URL` → *(İsteğe bağlı)* Zaman damgası sunucusu (varsayılan: DigiCert)

Bu değişkenler tanımlı değilse build işlemi normal şekilde **imzasız** olarak tamamlanır.

## Antivirüs Uyarıları Hakkında Önemli Not

Bu projede **hiçbir zararlı yazılım, keylogger, anti-VM, gizleme veya spyware kodu yoktur**. Masaüstü paketinde `powershell.exe` çağrıları, `%TEMP%` açıcı `portable` hedefi ve varsayılan `/force` parametresi kaldırılmıştır.

Ücretli bir **EV/OV Kod İmzalama Sertifikası** olmadan derlenen imzasız Electron/Chromium `.exe` dosyaları bazı antivirüs motorlarında **yanlış pozitif (false-positive)** verebilir. Güvenli kullanım için:

- `Setup.exe` yerine **`WinSweep-Driver-Studio-Win64.zip`** paketini tercih edebilir ve `SHA256SUMS.txt` ile doğrulayabilirsiniz.
- Kendi kod imzalama sertifikanızı GitHub Secrets'a ekleyerek imzalı sürüm üretebilirsiniz.
- Uygulamayı yerelde de çalıştırabilirsiniz:
  ```bash
  bun install --frozen-lockfile && bun run dev
  ```
