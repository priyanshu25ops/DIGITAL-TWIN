import sqlite3 from 'sqlite3';
import path from 'path';
import fs from 'fs';

const dbPath = path.resolve(__dirname, '../../fog.db');

// Ensure db directory exists
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('[FOG DB] Error opening SQLite database:', err.message);
    } else {
        console.log('[FOG DB] Connected to local SQLite cache database.');
        initializeTables();
    }
});

function initializeTables() {
    db.serialize(() => {
        // Telemetry Cache Table
        db.run(`
            CREATE TABLE IF NOT EXISTS telemetry_cache (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                device_id TEXT,
                timestamp INTEGER,
                soil_moisture REAL,
                temperature REAL,
                humidity REAL,
                water_level REAL,
                flow_rate REAL,
                total_water_used REAL,
                pump_status INTEGER,
                sync_status INTEGER DEFAULT 0
            )
        `);

        // Intrusion Alerts Table
        db.run(`
            CREATE TABLE IF NOT EXISTS intrusion_cache (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                timestamp INTEGER,
                detected_class TEXT,
                confidence REAL,
                sync_status INTEGER DEFAULT 0
            )
        `);
        
        console.log('[FOG DB] SQLite tables verified.');
    });
}

// Helper functions for inserting and fetching
export interface TelemetryRecord {
    device_id: string;
    timestamp: number;
    soil_moisture: number;
    temperature: number;
    humidity: number;
    water_level: number;
    flow_rate: number;
    total_water_used: number;
    pump_status: number;
}

export function cacheTelemetry(record: TelemetryRecord): Promise<void> {
    return new Promise((resolve, reject) => {
        const query = `
            INSERT INTO telemetry_cache 
            (device_id, timestamp, soil_moisture, temperature, humidity, water_level, flow_rate, total_water_used, pump_status, sync_status) 
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
        `;
        db.run(query, [
            record.device_id,
            record.timestamp,
            record.soil_moisture,
            record.temperature,
            record.humidity,
            record.water_level,
            record.flow_rate,
            record.total_water_used,
            record.pump_status
        ], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

export function getUnsyncedTelemetry(): Promise<any[]> {
    return new Promise((resolve, reject) => {
        db.all('SELECT * FROM telemetry_cache WHERE sync_status = 0', [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

export function markTelemetrySynced(ids: number[]): Promise<void> {
    return new Promise((resolve, reject) => {
        if (ids.length === 0) return resolve();
        const placeholders = ids.map(() => '?').join(',');
        const query = `UPDATE telemetry_cache SET sync_status = 1 WHERE id IN (${placeholders})`;
        db.run(query, ids, (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

export function cacheIntrusion(detectedClass: string, confidence: number): Promise<void> {
    return new Promise((resolve, reject) => {
        const query = `INSERT INTO intrusion_cache (timestamp, detected_class, confidence, sync_status) VALUES (?, ?, ?, 0)`;
        db.run(query, [Date.now(), detectedClass, confidence], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

export function getUnsyncedIntrusions(): Promise<any[]> {
    return new Promise((resolve, reject) => {
        db.all('SELECT * FROM intrusion_cache WHERE sync_status = 0', [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

export function markIntrusionsSynced(ids: number[]): Promise<void> {
    return new Promise((resolve, reject) => {
        if (ids.length === 0) return resolve();
        const placeholders = ids.map(() => '?').join(',');
        const query = `UPDATE intrusion_cache SET sync_status = 1 WHERE id IN (${placeholders})`;
        db.run(query, ids, (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}
