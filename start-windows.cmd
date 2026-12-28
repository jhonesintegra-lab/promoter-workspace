@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
set "WORKSPACE_NODE=node"
set "DESKTOP_NODE=C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1221-1159-0_26.1221.1159.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe"
%WORKSPACE_NODE% -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>nul
if not errorlevel 1 goto run
if not exist "%DESKTOP_NODE%" goto missing
set "WORKSPACE_NODE=%DESKTOP_NODE%"
:run
"%WORKSPACE_NODE%" server.mjs
if errorlevel 1 pause
exit /b
:missing
echo Node.js 24 or later is required to start the platform.
pause
exit /b 1
