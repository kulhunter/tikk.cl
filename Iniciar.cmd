@echo off
cd /d "%~dp0"
node -e "process.exit(Number(process.versions.node.split('.')[0])<24?1:0)" || (echo Instala Node.js 24 o superior desde nodejs.org & pause & exit /b 1)
call npm ci || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)
start "" cmd /c "timeout /t 3 >nul & start http://127.0.0.1:8787/?game=carrera"
call npm start
pause
