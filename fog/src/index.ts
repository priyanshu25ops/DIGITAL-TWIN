import express from 'express';
import mqtt from 'mqtt';
import axios from 'axios';
import dotenv from 'dotenv';
import client from 'prom-client';
import { 
    cacheTelemetry, 
    cacheIntrusion, 
    getUnsyncedTelemetry, 
    getUnsyncedIntrusions, 
    markTelemetrySynced, 
    markIntrusionsSynced 
} from './database';
import { TelemetryAggregator } from './aggregator';

dotenv.config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 5001;
const MQTT_BROKER_URL = process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883';
const CLOUD_API_URL = process.env.CLOUD_API_URL || 'http://localhost:5002/forward';
const FARM_ID = process.env.FARM_ID || 'farm_zone1';

// Prometheus Metrics Setup
const registry = new client.Registry();
client.collectDefaultMetrics({ register: registry });

const receivedPackets = new client.Counter({
    name: 'fog_received_packets_total',
    help: 'Total number of telemetry packets received from Edge sensors',
    labelNames: ['device_id'],
    registers: [registry]
});

const cachedPackets = new client.Counter({
    name: 'fog_cached_packets_total',
    help: 'Total packets stored in local SQLite cache',
    registers: [registry]
});

const forwardedPackets = new client.Counter({
    name: 'fog_forwarded_packets_total',
    help: 'Total telemetry packets forwarded to Cloud',
    labelNames: ['status'],
    registers: [registry]
});

const networkLatency = new client.Histogram({
    name: 'fog_to_cloud_latency_seconds',
    help: 'Latency of packet transmission to Cloud in seconds',
    buckets: [0.01, 0.05, 0.1, 0.5, 1, 2, 5],
    registers: [registry]
});

const cloudStatusGauge = new client.Gauge({
    name: 'fog_cloud_connection_status',
    help: 'Connection status to Cloud API (1 for Online, 0 for Offline)',
    registers: [registry]
});

// Initialize Telemetry Aggregator (Window size: 5 readings)
const aggregator = new TelemetryAggregator(5);

// Connect to local MQTT Broker
console.log(`[FOG] Connecting to MQTT Broker at ${MQTT_BROKER_URL}...`);
const mqttClient = mqtt.connect(MQTT_BROKER_URL, { protocolVersion: 4 });

mqttClient.on('connect', () => {
    console.log('[FOG] MQTT Client connected to local broker.');
    // Subscribe to sensor telemetry and alerts from zone 1
    mqttClient.subscribe('farm/+/sensors');
    mqttClient.subscribe('farm/+/alerts');
    console.log('[FOG] Subscribed to farm/+/sensors and farm/+/alerts');
});

mqttClient.on('message', async (topic, message) => {
    const payloadStr = message.toString();
    try {
        const payload = jsonParseSafe(payloadStr);
        if (!payload) return;

        if (topic.endsWith('/sensors')) {
            receivedPackets.inc({ device_id: payload.device_id });
            
            // 1. Save in local SQLite DB (resiliency cache)
            const record = {
                device_id: payload.device_id || 'unknown',
                timestamp: payload.timestamp || Date.now(),
                soil_moisture: payload.soil_moisture ?? 50.0,
                temperature: payload.temperature ?? 25.0,
                humidity: payload.humidity ?? 60.0,
                water_level: payload.water_level ?? 100.0,
                flow_rate: payload.flow_rate ?? 0.0,
                total_water_used: payload.total_water_used ?? 0.0,
                pump_status: payload.pump_status ? 1 : 0
            };
            
            await cacheTelemetry(record);
            cachedPackets.inc();

            // 2. Pass to local window aggregator
            const aggregatedRecord = aggregator.addReading(record);
            if (aggregatedRecord) {
                console.log(`[FOG AGGREGATOR] Window full. Forwarding aggregated telemetry: Moisture=${aggregatedRecord.soil_moisture}%, Temp=${aggregatedRecord.temperature}%`);
                // Forward via 5G Network Simulator to the Cloud
                forwardToCloud('telemetry', aggregatedRecord);
            }
        } 
        else if (topic.endsWith('/alerts')) {
            console.log(`[FOG ALERT] Urgent alert from Edge: ${payload.alert}`);
            // Forward alert immediately (URLLC class traffic)
            forwardToCloud('alert', {
                device_id: payload.device_id || 'unknown',
                alert: payload.alert,
                timestamp: payload.timestamp || Date.now()
            });
        }
    } catch (err: any) {
        console.error(`[FOG] Error processing MQTT message on topic ${topic}:`, err.message);
    }
});

// JSON Parse Helper
function jsonParseSafe(text: string) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

// Forward data to Cloud API (via 5G Simulator Proxy)
async function forwardToCloud(type: 'telemetry' | 'alert' | 'intrusion', data: any) {
    const startTime = Date.now();
    
    // Select the appropriate 5G QoS traffic class
    // mMTC for regular telemetry, URLLC for alerts/actuators, eMBB for images
    let trafficClass = 'mMTC';
    if (type === 'alert') {
        trafficClass = 'URLLC';
    } else if (type === 'intrusion') {
        trafficClass = 'eMBB';
    }

    try {
        const payload = {
            target_url: 'http://127.0.0.1:5000/api/v1/incoming', // Final target: Cloud Backend
            traffic_class: trafficClass,
            payload: {
                type,
                farm_id: FARM_ID,
                data
            }
        };

        const response = await axios.post(CLOUD_API_URL, payload, { timeout: 8000 });
        
        const latency = (Date.now() - startTime) / 1000;
        networkLatency.observe(latency);
        cloudStatusGauge.set(1);
        forwardedPackets.inc({ status: 'success' });
        
        console.log(`[FOG FORWARDER] Successfully sent ${type} via 5G Sim (${trafficClass}). Status: ${response.status}. Latency: ${latency}s`);
        return true;
    } catch (err: any) {
        cloudStatusGauge.set(0);
        forwardedPackets.inc({ status: 'fail' });
        console.error(`[FOG FORWARDER] Failed to forward to Cloud API via 5G Sim: ${err.message}. Data cached locally.`);
        return false;
    }
}

// Background sync loop for offline resilience cache
setInterval(async () => {
    try {
        // Sync cached telemetry
        const unsyncedTelemetry = await getUnsyncedTelemetry();
        if (unsyncedTelemetry.length > 0) {
            console.log(`[FOG SYNC] Found ${unsyncedTelemetry.length} unsynced telemetry records. Syncing...`);
            let syncedIds: number[] = [];
            for (const row of unsyncedTelemetry) {
                const success = await forwardToCloud('telemetry', {
                    device_id: row.device_id,
                    timestamp: row.timestamp,
                    soil_moisture: row.soil_moisture,
                    temperature: row.temperature,
                    humidity: row.humidity,
                    water_level: row.water_level,
                    flow_rate: row.flow_rate,
                    total_water_used: row.total_water_used,
                    pump_status: row.pump_status === 1
                });
                if (success) {
                    syncedIds.push(row.id);
                } else {
                    break; // stop syncing if cloud is still unreachable
                }
            }
            if (syncedIds.length > 0) {
                await markTelemetrySynced(syncedIds);
                console.log(`[FOG SYNC] Synced and marked ${syncedIds.length} telemetry records.`);
            }
        }

        // Sync cached intrusions
        const unsyncedIntrusions = await getUnsyncedIntrusions();
        if (unsyncedIntrusions.length > 0) {
            console.log(`[FOG SYNC] Found ${unsyncedIntrusions.length} unsynced intrusion records. Syncing...`);
            let syncedIds: number[] = [];
            for (const row of unsyncedIntrusions) {
                const success = await forwardToCloud('intrusion', {
                    timestamp: row.timestamp,
                    detected_class: row.detected_class,
                    confidence: row.confidence
                });
                if (success) {
                    syncedIds.push(row.id);
                } else {
                    break;
                }
            }
            if (syncedIds.length > 0) {
                await markIntrusionsSynced(syncedIds);
                console.log(`[FOG SYNC] Synced and marked ${syncedIds.length} intrusion records.`);
            }
        }
    } catch (err: any) {
        console.error('[FOG SYNC] Error in offline cache sync background task:', err.message);
    }
}, 15000); // Check every 15 seconds

// REST endpoint for actuator commands from Cloud
app.post('/api/commands', (req, res) => {
    const { command, payload } = req.body;
    console.log(`[FOG GATEWAY] Received Command from Cloud API: ${command} with payload:`, payload);

    if (command === 'set_pump') {
        const topic = `farm/${payload.zone_id}/actuators`;
        const mqttMsg = JSON.stringify({ pump: payload.status });
        
        mqttClient.publish(topic, mqttMsg);
        console.log(`[FOG GATEWAY] Dispatched MQTT command to topic ${topic}: ${mqttMsg}`);
        return res.json({ status: 'dispatched', topic, payload: mqttMsg });
    }
    
    if (command === 'reset_safety') {
        const topic = `farm/${payload.zone_id}/actuators`;
        const mqttMsg = JSON.stringify({ reset_safety: true });
        
        mqttClient.publish(topic, mqttMsg);
        console.log(`[FOG GATEWAY] Dispatched MQTT command to topic ${topic}: ${mqttMsg}`);
        return res.json({ status: 'dispatched', topic, payload: mqttMsg });
    }

    return res.status(400).json({ error: 'Unknown command' });
});

// REST endpoint for local YOLOv8 animal detection alerts
app.post('/api/intrusion', async (req, res) => {
    const { detected_class, confidence } = req.body;
    console.log(`[FOG VISION ALERT] Local YOLOv8 detected ${detected_class} with confidence ${confidence}`);

    // 1. Cache intrusion event in local SQLite
    await cacheIntrusion(detected_class, confidence);

    // 2. Send instant alarm to Edge via MQTT to trigger deterrent sprinkler
    const topic = `farm/zone1/actuators`;
    const deterrentMsg = JSON.stringify({ pump: true }); // trigger sprinkler
    mqttClient.publish(topic, deterrentMsg);
    
    const alertMsg = JSON.stringify({ alert: `WARNING: Intruder detected [${detected_class}]. Triggering deterrent sprinkler.` });
    mqttClient.publish('farm/zone1/alerts', alertMsg);
    
    console.log(`[FOG VISION] Deterrance command sent to edge: ${deterrentMsg}`);

    // 3. Forward intrusion event to Cloud (eMBB class traffic)
    forwardToCloud('intrusion', {
        timestamp: Date.now(),
        detected_class,
        confidence
    });

    res.json({ status: 'processed_intrusion', detected_class });
});

// Prometheus metrics endpoint
app.get('/metrics', async (req, res) => {
    try {
        res.set('Content-Type', registry.contentType);
        res.end(await registry.metrics());
    } catch (err: any) {
        res.status(500).end(err.message);
    }
});

app.get('/health', (req, res) => {
    res.json({ status: 'healthy', database: 'online', mqtt: mqttClient.connected ? 'online' : 'offline' });
});

app.listen(PORT, () => {
    console.log(`[FOG GATEWAY] Server listening on port ${PORT}`);
});
