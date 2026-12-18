@echo off
rem Build or update data\game-data.json from your own Star Citizen install.
rem Drag your StarCitizen or LIVE folder onto this file, or run:
rem   tools\update-game-data.bat "D:\path\to\StarCitizen" [--channel PTU]
setlocal
"%SystemRoot%\System32\where.exe" node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.15 or newer is required: https://nodejs.org
  set "RESULT=1"
) else (
  node "%~dp0update-game-data.js" %*
)
if not defined RESULT set "RESULT=%ERRORLEVEL%"
rem Keep the window open when started by double-click or drag and drop.
setlocal enabledelayedexpansion
if not defined NO_PAUSE if not "!CMDCMDLINE:%~nx0=!"=="!CMDCMDLINE!" pause
exit /b %RESULT%
