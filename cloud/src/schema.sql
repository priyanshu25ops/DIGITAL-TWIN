-- Drop tables if they exist (for clean runs)
DROP TABLE IF EXISTS system_logs CASCADE;
DROP TABLE IF EXISTS ml_predictions CASCADE;
DROP TABLE IF EXISTS dt_states CASCADE;
DROP TABLE IF EXISTS intrusions CASCADE;
DROP TABLE IF EXISTS alerts CASCADE;
DROP TABLE IF EXISTS telemetry CASCADE;
DROP TABLE IF EXISTS fields CASCADE;
DROP TABLE IF EXISTS farms CASCADE;

-- 1. Farms Table
CREATE TABLE farms (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    location VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Fields/Zones Table
CREATE TABLE fields (
    id SERIAL PRIMARY KEY,
    farm_id VARCHAR(50) REFERENCES farms(id) ON DELETE CASCADE,
    zone_name VARCHAR(50) NOT NULL,
    soil_type VARCHAR(50) DEFAULT 'Loamy',
    crop_type VARCHAR(50) DEFAULT 'Tomato',
    target_moisture REAL DEFAULT 45.0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. Telemetry Table
CREATE TABLE telemetry (
    id SERIAL PRIMARY KEY,
    farm_id VARCHAR(50) REFERENCES farms(id) ON DELETE CASCADE,
    device_id VARCHAR(50) NOT NULL,
    timestamp BIGINT NOT NULL,
    soil_moisture REAL NOT NULL,
    temperature REAL NOT NULL,
    humidity REAL NOT NULL,
    water_level REAL NOT NULL,
    flow_rate REAL NOT NULL,
    total_water_used REAL NOT NULL,
    pump_status BOOLEAN NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. Alerts Table
CREATE TABLE alerts (
    id SERIAL PRIMARY KEY,
    farm_id VARCHAR(50) REFERENCES farms(id) ON DELETE CASCADE,
    device_id VARCHAR(50) NOT NULL,
    message TEXT NOT NULL,
    timestamp BIGINT NOT NULL,
    level VARCHAR(20) DEFAULT 'INFO',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. Animal Intrusions Table
CREATE TABLE intrusions (
    id SERIAL PRIMARY KEY,
    farm_id VARCHAR(50) REFERENCES farms(id) ON DELETE CASCADE,
    timestamp BIGINT NOT NULL,
    detected_class VARCHAR(50) NOT NULL,
    confidence REAL NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. Digital Twin States Table
CREATE TABLE dt_states (
    id SERIAL PRIMARY KEY,
    farm_id VARCHAR(50) REFERENCES farms(id) ON DELETE CASCADE,
    crop_growth_stage INTEGER NOT NULL, -- in days
    simulated_soil_moisture REAL NOT NULL,
    simulated_health_score REAL NOT NULL, -- 0 to 100
    calculated_evapotranspiration REAL NOT NULL, -- mm/day
    last_sync_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. ML Predictions Table
CREATE TABLE ml_predictions (
    id SERIAL PRIMARY KEY,
    farm_id VARCHAR(50) REFERENCES farms(id) ON DELETE CASCADE,
    crop_yield_prediction REAL NOT NULL, -- kg/hectare
    recommended_irrigation_volume REAL NOT NULL, -- liters/day
    predicted_disease_risk REAL NOT NULL, -- percentage
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 8. Unified System Logs Table
CREATE TABLE system_logs (
    id SERIAL PRIMARY KEY,
    service_name VARCHAR(50) NOT NULL, -- Edge, Fog, Cloud, 5G_Sim, ML
    level VARCHAR(10) NOT NULL, -- INFO, WARNING, ERROR, CRITICAL
    message TEXT NOT NULL,
    -- 5G Simulator Network Metrics (captured at ingestion)
    network_latency_sec REAL,
    network_sinr_db REAL,
    network_distance_meters REAL,
    traffic_class VARCHAR(10),
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexing for performance
CREATE INDEX idx_telemetry_farm_time ON telemetry(farm_id, timestamp DESC);
CREATE INDEX idx_logs_service_time ON system_logs(service_name, timestamp DESC);
CREATE INDEX idx_alerts_time ON alerts(timestamp DESC);

-- Seeding Default Records
INSERT INTO farms (id, name, location) VALUES ('farm_zone1', 'Green Horizon Experimental Farm', 'Zone A - Precision Farming Sector');
INSERT INTO fields (farm_id, zone_name, soil_type, crop_type, target_moisture) VALUES ('farm_zone1', 'zone1', 'Sandy Clay Loam', 'Tomato', 45.0);
