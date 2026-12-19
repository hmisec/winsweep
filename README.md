# WinSweep Driver Studio

Windows 11 DriverStore cleaner, native C++20 engine, update manager, restore point toolkit, and maintenance studio.

## GitHub'dan `.exe` Olarak İndirme (How to Download `.exe`)

Bu depo push edildiğinde **GitHub Actions** otomatik olarak Windows 11 üzerinde hem masaüstü uygulamasını hem de native C++20 temizlik motorunu derler:

1. Bu uygulamayı **GitHub** panelinden kendi GitHub deponuza gönderin.
2. GitHub'da deponuzun **Actions** sekmesini açın.
3. **Build Windows 11 EXE** iş akışının bitmesini bekleyin (gerekirse **Run workflow** butonuna tıklayın).
4. İş akışı tamamlandığında sayfanın altındaki **Artifacts** bölümünden şunları doğrudan indirin:
   - **`WinSweep-Driver-Studio-Windows-EXE`** → Kurulumlu `Setup.exe` ve tek dosya **`WinSweep-Driver-Studio-Portable.exe`**
   - **`winsweep-engine-exe`** → Bağımsız C++20 komut satırı motoru (`winsweep-engine.exe`)
5. İsterseniz bir sürüm etiketi (`git tag v1.0.0 && git push origin v1.0.0`) gönderdiğinizde `.exe` dosyaları otomatik olarak **Releases** sekmesine eklenir.

## Yerel Derleme (Opsiyonel)

- **Web Geliştirme:** `npm install && npm run dev`
- **C++20 Motoru:** Visual Studio Build Tools + CMake ile:
  ```powershell
  cmake -S engine -B engine/build -A x64
  cmake --build engine/build --config Release
  ```
