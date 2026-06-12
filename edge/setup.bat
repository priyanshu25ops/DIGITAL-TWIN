@echo off
echo ===================================================
echo Setting up Edge Layer for Smart Agriculture System
echo ===================================================

echo Creating Python virtual environment...
python -m venv venv
if %errorlevel% neq 0 (
    echo Python venv creation failed! Please ensure Python is in your PATH.
    exit /b %errorlevel%
)

echo Activating virtual environment and installing paho-mqtt...
call venv\Scripts\activate
python -m pip install --upgrade pip
pip install paho-mqtt

echo.
echo ===================================================
echo [SUCCESS] Edge simulator dependencies installed.
echo.
echo Physical hardware compile note:
echo If you have physical ESP32 connected, install PlatformIO CLI and run:
echo    cd edge ^& pio run
echo.
echo Virtual Simulator run command:
echo    npm run edge:sim
echo ===================================================
