@echo off
rem Make a new article (news-YYYYMMDD.html) from hinagata-news.html and open it in Homepage Builder.
rem The steps are in _guide\new-news.ps1 (UTF-8 with BOM, so that Windows PowerShell reads the Japanese messages).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0_guide\new-news.ps1"
if errorlevel 1 pause
