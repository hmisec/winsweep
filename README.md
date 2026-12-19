# WinSweep Driver Studio

Windows 11 DriverStore cleaner, orphaned CLSID/COM registry cleaner, update manager, restore point toolkit, and maintenance studio.

## GitHub'dan `.exe` Olarak İndirme (How to Download `.exe`)

Bu depo push edildiğinde **GitHub Actions** otomatik olarak Windows 11 masaüstü uygulamasını derler:

1. Bu uygulamayı **GitHub** panelinden kendi GitHub deponuza gönderin.
2. GitHub'da deponuzun **Actions** sekmesini açın.
3. **Build Windows 11 EXE** iş akışının bitmesini bekleyin (gerekirse **Run workflow** butonuna tıklayın).
4. İş akışı tamamlandığında sayfanın altındaki **Artifacts** bölümünden **`WinSweep-Driver-Studio-Windows-EXE`** dosyasını indirin:
   - **`WinSweep-Driver-Studio-Setup.exe`** → Kurulumlu masaüstü uygulaması
   - **`WinSweep-Driver-Studio-Portable.exe`** → Tek dosya taşınabilir sürüm
5. İsterseniz bir sürüm etiketi (`git tag v1.0.0 && git push origin v1.0.0`) gönderdiğinizde `.exe` dosyaları otomatik olarak **Releases** sekmesine eklenir.

## Yerel Geliştirme

```bash
npm install && npm run dev
```
