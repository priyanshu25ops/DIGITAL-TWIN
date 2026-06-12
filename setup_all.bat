@echo off
echo ====================================================================
echo    MASTER SETUP - SMART AGRICULTURE SYSTEM (EDGE-FOG-CLOUD + 5G)
echo ====================================================================
echo.

echo STEP 1: Launching Docker Containers (PostgreSQL, Redis, MQTT, Prometheus, Grafana)...
docker compose up -d
if %errorlevel% neq 0 (
    echo [WARNING] Docker Compose startup failed. Please verify that Docker Desktop is running!
) else (
    echo [SUCCESS] Core backing services are running.
)
echo.

echo STEP 2: Setting up Edge firmware dependencies and simulator environment...
cd edge
call setup.bat
cd ..
echo.

echo STEP 3: Setting up Fog Node gateway modules and YOLOv8 vision service...
cd fog
call setup.bat
cd ..
echo.

echo STEP 4: Setting up 5G Channel Network Emulator...
cd network_simulator
call setup.bat
cd ..
echo.

echo STEP 5: Setting up Cloud Backend API and FastAPI ML Models...
cd cloud
call setup.bat
cd ..
echo.

echo STEP 6: Setting up Next.js Dashboard client...
cd dashboard
call setup.bat
cd ..
echo.

echo ====================================================================
echo    [SUCCESS] MASTER SETUP COMPLETED FOR ALL LAYERS
echo ====================================================================
echo.
echo Please run each layer in separate terminal windows (or use concurrently):
echo.
echo  1. Start Docker Containers:      npm run infra:up
echo  2. Start ESP32 Edge Simulator:   npm run edge:sim
echo  3. Start Fog Gateway Node:       npm run fog:start
echo  4. Start Fog YOLOv8 service:     npm run fog:vision
echo  5. Start 5G Network Simulator:   npm run netsim:start
echo  6. Start Cloud API Backend:      npm run cloud:start
echo  7. Start Cloud ML Service:       npm run cloud:ml
echo  8. Start Next.js Dashboard:      npm run dash:start
echo.
echo Web UI endpoints:
echo  - Next.js Precision Dashboard:  http://localhost:3005
echo  - Grafana Unified Logs Monitor:  http://localhost:4000 (Creds: admin/admin)
echo  - Prometheus Scraper Portal:     http://localhost:9090
echo ====================================================================
