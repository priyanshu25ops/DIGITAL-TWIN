@echo off
echo ===================================================
echo Setting up Cloud Layer for Smart Agriculture System
echo ===================================================

echo Installing Node.js TypeScript dependencies...
call npm install
if %errorlevel% neq 0 (
    echo npm install failed! Please ensure Node.js is installed.
    exit /b %errorlevel%
)

echo Creating Python virtual environment for FastAPI ML service...
python -m venv venv_ml
if %errorlevel% neq 0 (
    echo Python venv creation failed!
    exit /b %errorlevel%
)

echo Activating virtual environment and installing PyTorch/scikit-learn...
call venv_ml\Scripts\activate
python -m pip install --upgrade pip
pip install fastapi uvicorn scikit-learn xgboost pandas numpy pydantic
if %errorlevel% neq 0 (
    echo Python dependencies installation failed!
    exit /b %errorlevel%
)

echo.
echo ===================================================
echo [SUCCESS] Cloud Backend and Machine Learning setup complete.
echo.
echo Commands to run:
echo    Start Express API:  npm run cloud:start
echo    Start ML API:       npm run cloud:ml
echo ===================================================
