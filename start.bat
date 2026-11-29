@echo off
cd /d "%~dp0"
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"

REM Hentikan server GudanKu lama yang masih berjalan di port 3000.
REM Jika server lama tetap hidup saat build ulang, browser meminta file build lama (ChunkLoadError / 400).
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3000" ^| findstr "LISTENING"') do (
  echo Menghentikan server lama di port 3000 - PID %%p
  taskkill /F /PID %%p >nul 2>&1
)

if not exist "node_modules" (
  echo Menginstal dependensi...
  call npm.cmd install --legacy-peer-deps
)

REM Selalu build ulang agar perubahan kode terbaru (UI) ikut tampil.
echo Membangun aplikasi produksi versi terbaru...
if exist ".next" rmdir /s /q ".next"
call npm.cmd run build
if errorlevel 1 (
  echo Build gagal. Periksa pesan error di atas.
  pause
  exit /b 1
)
start "" http://localhost:3000/
call npm.cmd run start
