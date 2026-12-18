@echo off
cd /d "%~dp0"
title AzWeave
node server.mjs --open
if errorlevel 1 pause
