import express from 'express';
import { Client } from 'pg';
import { createClient } from 'redis';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { DigitalTwinManager } from './digital_twin';

const app = express();
app.use(express.json());

// CORS headers configuration for Next.js browser client
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-5g-latency-sec, X-5g-sinr-db, X-5g-distance-meters, X-5g-traffic-class');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

const PORT = 5000;
const FOG_GATEWAY_URL = 'http://127.0.0.1:5001/api/commands';
const ML_SERVICE_URL = 'http://127.0.0.1:8000';

// PostgreSQL client
const pgClient = new Client({
    connectionString: 'postgresql://postgres:postgrespassword@localhost:5432/smartagri'
});

// Redis Client
const redisClient = createClient({
    url: 'redis://localhost:6379'
});

let dtManager: DigitalTwinManager;
const wsClients: Set<WebSocket> = new Set();

// Create HTTP server to share port between Express and WebSockets
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws) => {
    console.log('[CLOUD WS] Next.js Dashboard client connected.');
    wsClients.add(ws);
    
    // Send initial states
    if (dtManager) {
        ws.send(JSON.stringify({ type: 'twin_update', data: dtManager.getLatestState() }));
    }

    ws.on('close', () => {
        wsClients.delete(ws);
        console.log('[CLOUD WS] Client disconnected.');
    });
});

function broadcast(type: string, data: any) {
    const payload = JSON.stringify({ type, data });
    wsClients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
        }
    });
}

// Database retrying and connection loop
let useMockDb = false;
const mockTelemetry: any[] = [];
const mockAlerts: any[] = [];
const mockIntrusions: any[] = [];
const mockPredictions: any[] = [];
const mockLogs: any[] = [];

// Log writer helper
async function logSystemEvent(
    service: string, 
    level: 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL', 
    message: string, 
    reqHeaders?: any
) {
    try {
        const latency = reqHeaders?.['x-5g-latency-sec'] ? parseFloat(reqHeaders['x-5g-latency-sec']) : null;
        const sinr = reqHeaders?.['x-5g-sinr-db'] ? parseFloat(reqHeaders['x-5g-sinr-db']) : null;
        const distance = reqHeaders?.['x-5g-distance-meters'] ? parseFloat(reqHeaders['x-5g-distance-meters']) : null;
        const tc = reqHeaders?.['x-5g-traffic-class'] || null;

        if (useMockDb) {
            mockLogs.unshift({
                id: mockLogs.length + 1,
                service_name: service,
                level,
                message,
                network_latency_sec: latency,
                network_sinr_db: sinr,
                network_distance_meters: distance,
                traffic_class: tc,
                timestamp: new Date().toISOString()
            });
            console.log(`[MOCK LOG - ${service}] [${level}] ${message}`);
            return;
        }

        const query = `
            INSERT INTO system_logs 
            (service_name, level, message, network_latency_sec, network_sinr_db, network_distance_meters, traffic_class) 
            VALUES ($1, $2, $3, $4, $5, $6, $7)
        `;
        await pgClient.query(query, [service, level, message, latency, sinr, distance, tc]);
    } catch (err: any) {
        console.error('[CLOUD LOGGER ERROR] Failed to write system log:', err.message);
    }
}

// REST: Ingestion gateway for Fog Node
app.post('/api/v1/incoming', async (req, res) => {
    const { type, farm_id, data } = req.body;
    const headers = req.headers;

    // Log the packet arrival along with 5G metrics
    const trafficClass = headers['x-5g-traffic-class'] || 'mMTC';
    const latencyMs = headers['x-5g-latency-sec'] ? (parseFloat(headers['x-5g-latency-sec'] as string) * 1000).toFixed(1) : 'unknown';
    
    console.log(`[CLOUD INGEST] Packet received via 5G (${trafficClass}) with simulated latency: ${latencyMs}ms. Type: ${type}`);

    try {
        if (type === 'telemetry') {
            if (useMockDb) {
                mockTelemetry.push({
                    farm_id,
                    device_id: data.device_id,
                    timestamp: Number(data.timestamp),
                    soil_moisture: data.soil_moisture,
                    temperature: data.temperature,
                    humidity: data.humidity,
                    water_level: data.water_level,
                    flow_rate: data.flow_rate,
                    total_water_used: data.total_water_used,
                    pump_status: data.pump_status
                });
                if (mockTelemetry.length > 50) mockTelemetry.shift();
            } else {
                const query = `
                    INSERT INTO telemetry 
                    (farm_id, device_id, timestamp, soil_moisture, temperature, humidity, water_level, flow_rate, total_water_used, pump_status) 
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                `;
                await pgClient.query(query, [
                    farm_id,
                    data.device_id,
                    BigInt(data.timestamp),
                    data.soil_moisture,
                    data.temperature,
                    data.humidity,
                    data.water_level,
                    data.flow_rate,
                    data.total_water_used,
                    data.pump_status
                ]);
            }

            // Cache latest values in Redis for rapid dashboards
            if (!useMockDb) {
                await redisClient.set(`telemetry:latest:${farm_id}`, JSON.stringify(data));
            }

            // Log event
            await logSystemEvent('Cloud', 'INFO', `Stored aggregated sensor telemetry. Moisture: ${data.soil_moisture}%, Temp: ${data.temperature}C.`, headers);

            // Sync Digital Twin
            if (dtManager) {
                await dtManager.syncWithPhysical({
                    soil_moisture: data.soil_moisture,
                    temperature: data.temperature,
                    humidity: data.humidity,
                    pump_status: data.pump_status,
                    flow_rate: data.flow_rate
                });
                broadcast('twin_update', dtManager.getLatestState());
            }

            // Run ML Inference periodically (every telemetry aggregate tick)
            triggerMLInference(farm_id, data);

            // Broadcast telemetry to ws clients
            broadcast('telemetry_update', data);
        } 
        
        else if (type === 'alert') {
            const alertLevel = data.alert.includes('CRITICAL') ? 'CRITICAL' : (data.alert.includes('ALERT') ? 'WARNING' : 'INFO');
            
            if (useMockDb) {
                mockAlerts.unshift({
                    farm_id,
                    device_id: data.device_id,
                    message: data.alert,
                    timestamp: Number(data.timestamp),
                    level: alertLevel
                });
            } else {
                const query = `
                    INSERT INTO alerts (farm_id, device_id, message, timestamp, level) 
                    VALUES ($1, $2, $3, $4, $5)
                `;
                await pgClient.query(query, [farm_id, data.device_id, data.alert, BigInt(data.timestamp), alertLevel]);
            }

            await logSystemEvent('Edge', alertLevel, `Edge Alert: ${data.alert}`, headers);
            broadcast('alert_update', { message: data.alert, timestamp: data.timestamp, level: alertLevel });
        } 
        
        else if (type === 'intrusion') {
            if (useMockDb) {
                mockIntrusions.unshift({
                    farm_id,
                    timestamp: Number(data.timestamp),
                    detected_class: data.detected_class,
                    confidence: data.confidence
                });
            } else {
                const query = `
                    INSERT INTO intrusions (farm_id, timestamp, detected_class, confidence) 
                    VALUES ($1, $2, $3, $4)
                `;
                await pgClient.query(query, [farm_id, BigInt(data.timestamp), data.detected_class, data.confidence]);
            }

            await logSystemEvent('Fog_Vision', 'WARNING', `SECURITY ALERT: Detected intruder animal [${data.detected_class}] in zone. Deterrent activated.`, headers);
            broadcast('intrusion_update', data);
        }

        res.json({ success: true });
    } catch (err: any) {
        console.error('[CLOUD INGEST ERROR]', err.message);
        res.status(500).json({ error: err.message });
    }
});

// Trigger predictions from FastAPI ML service
async function triggerMLInference(farmId: string, telemetry: any) {
    try {
        const dtState = dtManager.getLatestState();
        
        // 1. Predict Crop Yield
        const yieldRes = await axios.post(`${ML_SERVICE_URL}/predict/yield`, {
            crop_type: "Tomato",
            water_used_liters: telemetry.total_water_used,
            avg_soil_moisture: telemetry.soil_moisture,
            avg_temperature: telemetry.temperature,
            growth_days: dtState.crop_growth_stage
        });

        // 2. Predict Irrigation Needs
        const irrigRes = await axios.post(`${ML_SERVICE_URL}/predict/irrigation`, {
            crop_type: "Tomato",
            current_moisture: telemetry.soil_moisture,
            target_moisture: 45.0,
            forecast_temp: telemetry.temperature + 1.0, // mock forecast
            forecast_humidity: telemetry.humidity - 5.0,
            growth_days: dtState.crop_growth_stage
        });

        // 3. Predict Disease Risk
        const diseaseRes = await axios.post(`${ML_SERVICE_URL}/predict/disease`, {
            avg_temperature: telemetry.temperature,
            avg_humidity: telemetry.humidity,
            soil_moisture: telemetry.soil_moisture,
            growth_days: dtState.crop_growth_stage
        });

        const predictedYield = yieldRes.data.predicted_yield_kg_per_hectare;
        const recommendedIrrig = irrigRes.data.recommended_irrigation_liters;
        const diseaseRisk = diseaseRes.data.predicted_disease_risk_percentage;

        if (useMockDb) {
            mockPredictions.unshift({
                farm_id: farmId,
                crop_yield_prediction: predictedYield,
                recommended_irrigation_volume: recommendedIrrig,
                predicted_disease_risk: diseaseRisk,
                timestamp: new Date().toISOString()
            });
        } else {
            // Store predictions in Postgres
            const query = `
                INSERT INTO ml_predictions 
                (farm_id, crop_yield_prediction, recommended_irrigation_volume, predicted_disease_risk) 
                VALUES ($1, $2, $3, $4)
            `;
            await pgClient.query(query, [
                farmId,
                predictedYield,
                recommendedIrrig,
                diseaseRisk
            ]);
        }

        await logSystemEvent('ML', 'INFO', `Executed ML inference. Yield: ${predictedYield} kg/ha, Rec Irrigation: ${recommendedIrrig} L, Disease Risk: ${diseaseRisk}%`);
        
        const mlPayload = {
            crop_yield_prediction: predictedYield,
            recommended_irrigation_volume: recommendedIrrig,
            predicted_disease_risk: diseaseRisk,
            timestamp: new Date()
        };
        
        broadcast('ml_update', mlPayload);

    } catch (err: any) {
        console.error('[CLOUD ML TRIGGER ERROR] Failed to fetch ML predictions:', err.message);
    }
}

// REST: Dispatches command down to Fog
app.post('/api/v1/commands', async (req, res) => {
    const { command, payload } = req.body;
    console.log(`[CLOUD COMMAND] Issuing command: ${command}`);

    try {
        // Log locally
        await logSystemEvent('Cloud', 'INFO', `User issued command [${command}] to zone: ${payload.zone_id}`);
        
        // Forward to local Fog Gateway API over HTTP (acting as local channel)
        const response = await axios.post(FOG_GATEWAY_URL, { command, payload });
        res.json(response.data);
    } catch (err: any) {
        console.error('[CLOUD COMMAND ERROR] Failed to dispatch command to Fog gateway:', err.message);
        res.status(502).json({ error: 'Failed to communicate with Fog gateway' });
    }
});

// REST: API Telemetry Query
app.get('/api/v1/telemetry', async (req, res) => {
    try {
        if (useMockDb) {
            return res.json(mockTelemetry);
        }
        const result = await pgClient.query('SELECT * FROM telemetry ORDER BY timestamp DESC LIMIT 40');
        res.json(result.rows.reverse());
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

// REST: API Alerts Query
app.get('/api/v1/alerts', async (req, res) => {
    try {
        if (useMockDb) {
            return res.json(mockAlerts);
        }
        const result = await pgClient.query('SELECT * FROM alerts ORDER BY timestamp DESC LIMIT 20');
        res.json(result.rows);
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

// REST: API Intrusions Query
app.get('/api/v1/intrusions', async (req, res) => {
    try {
        if (useMockDb) {
            return res.json(mockIntrusions);
        }
        const result = await pgClient.query('SELECT * FROM intrusions ORDER BY timestamp DESC LIMIT 20');
        res.json(result.rows);
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

// REST: API Logs Query
app.get('/api/v1/logs', async (req, res) => {
    try {
        if (useMockDb) {
            return res.json(mockLogs);
        }
        const result = await pgClient.query('SELECT * FROM system_logs ORDER BY timestamp DESC LIMIT 50');
        res.json(result.rows);
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

// REST: API Digital Twin latest state
app.get('/api/v1/twin', (req, res) => {
    if (dtManager) {
        res.json(dtManager.getLatestState());
    } else {
        res.status(503).json({ error: 'Digital Twin service not ready' });
    }
});

// REST: API ML latest predictions
app.get('/api/v1/predictions', async (req, res) => {
    try {
        if (useMockDb) {
            return res.json(mockPredictions[0] || {});
        }
        const result = await pgClient.query('SELECT * FROM ml_predictions ORDER BY timestamp DESC LIMIT 1');
        res.json(result.rows[0] || {});
    } catch (err: any) {
        res.status(500).json({ error: err.message });
    }
});

// Database retrying and connection loop
async function initDatabaseAndServer() {
    console.log('[DATABASE] Connecting to PostgreSQL database...');
    let retries = 3;
    while (retries > 0) {
        try {
            await pgClient.connect();
            console.log('[DATABASE] Connected to PostgreSQL successfully.');
            
            // Set up tables
            const sqlPath = path.resolve(__dirname, 'schema.sql');
            const sql = fs.readFileSync(sqlPath, 'utf8');
            await pgClient.query(sql);
            console.log('[DATABASE] Database tables seeded and schema initialized.');
            break;
        } catch (err: any) {
            console.error(`[DATABASE] Connection failed. Retries left: ${retries - 1}. Error: ${err.message}`);
            retries--;
            if (retries > 0) {
                await new Promise((r) => setTimeout(r, 2000));
            }
        }
    }

    if (retries === 0) {
        console.warn('[DATABASE] PostgreSQL offline. Activating In-Memory Simulation Database Mode.');
        useMockDb = true;
    }

    // Connect to Redis
    try {
        await redisClient.connect();
        console.log('[REDIS] Connected to Redis cache successfully.');
    } catch (err: any) {
        console.warn('[REDIS] Connection failed. Running without cache.');
    }

    // Start Digital Twin
    dtManager = new DigitalTwinManager(pgClient);
    if (useMockDb) {
        dtManager.useMockDb = true;
    }
    console.log('[DIGITAL TWIN] Digital Twin simulator running.');

    // Start server
    server.listen(PORT, () => {
        console.log(`[CLOUD BACKEND] Server listening on port ${PORT}`);
    });
}

initDatabaseAndServer();
