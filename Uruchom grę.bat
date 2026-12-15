@echo off
rem Kotoba: uruchamia gre jednym kliknieciem i otwiera ja w przegladarce.
cd /d "%~dp0"
title Kotoba

rem Gra juz dziala (np. w innym oknie): wystarczy otworzyc przegladarke.
netstat -ano | findstr /r /c:":5199 .*LISTENING" >nul
if %errorlevel%==0 (
  start "" "http://127.0.0.1:5199"
  exit /b 0
)

where npm >nul 2>nul
if errorlevel 1 (
  echo Nie znaleziono Node.js. Zainstaluj go ze strony https://nodejs.org i sprobuj ponownie.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Pierwsze uruchomienie: instaluje potrzebne pakiety, to potrwa chwile...
  call npm install
  if errorlevel 1 (
    echo Instalacja sie nie udala.
    pause
    exit /b 1
  )
)

echo.
echo  Kotoba startuje. Gra otworzy sie sama w przegladarce:
echo  http://127.0.0.1:5199
echo.
echo  Nie zamykaj tego okna, dopoki grasz. Zamkniecie okna wylacza gre.
echo.
call npm run dev -- --open
pause
