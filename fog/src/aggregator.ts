import { TelemetryRecord } from './database';

export class TelemetryAggregator {
    private buffer: TelemetryRecord[] = [];
    private windowSize: number;

    constructor(windowSize: number = 5) { // Aggregate every 5 readings
        this.windowSize = windowSize;
    }

    /**
     * Adds a reading to the buffer.
     * Returns the aggregated reading if the window size is met, otherwise null.
     */
    public addReading(reading: TelemetryRecord): TelemetryRecord | null {
        this.buffer.push(reading);
        
        if (this.buffer.length >= this.windowSize) {
            const aggregated = this.aggregate();
            this.buffer = []; // Reset buffer
            return aggregated;
        }
        
        return null;
    }

    private aggregate(): TelemetryRecord {
        const count = this.buffer.length;
        
        let sumMoisture = 0;
        let sumTemp = 0;
        let sumHumidity = 0;
        let sumLevel = 0;
        let sumFlow = 0;

        for (const r of this.buffer) {
            sumMoisture += r.soil_moisture;
            sumTemp += r.temperature;
            sumHumidity += r.humidity;
            sumLevel += r.water_level;
            sumFlow += r.flow_rate;
        }

        // Get the latest reading details for non-aggregatable items
        const latest = this.buffer[count - 1];

        return {
            device_id: latest.device_id,
            timestamp: latest.timestamp, // Use latest timestamp
            soil_moisture: parseFloat((sumMoisture / count).toFixed(2)),
            temperature: parseFloat((sumTemp / count).toFixed(2)),
            humidity: parseFloat((sumHumidity / count).toFixed(2)),
            water_level: parseFloat((sumLevel / count).toFixed(2)),
            flow_rate: parseFloat((sumFlow / count).toFixed(2)),
            total_water_used: latest.total_water_used, // Total cumulative volume
            pump_status: latest.pump_status
        };
    }
}
