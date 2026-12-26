@echo off
title Annamaliyar Oil Store WhatsApp Agent (24x7 Auto-Restart)
cd /d "%~dp0"
:loop
echo [%date% %time%] Starting WhatsApp Gemini Assistant... >> bot_forever.log
node index.js >> bot_forever.log 2>&1
echo [%date% %time%] Process exited with code %errorlevel%. Restarting in 3 seconds... >> bot_forever.log
timeout /t 3 /nobreak > nul
goto loop
