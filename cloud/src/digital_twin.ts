import { Client } from 'pg';

export interface DigitalTwinState {
    farm_id: string;
    crop_growth_stage: number; // In virtual days
    simulated_soil_moisture: number;
    simulated_health_score: number;
    calculated_evapotranspiration: number; // mm/day
}

export class DigitalTwinManager {
    private pgClient: Client;
    public useMockDb: boolean = false;
    private state: DigitalTwinState = {
        farm_id: 'farm_zone1',
        crop_growth_stage: 1, // Start at day 1
        simulated_soil_moisture: 50.0,
        simulated_health_score: 95.0,
        calculated_evapotranspiration: 3.2
    };

    private lastSimulationTime: number = Date.now();
    private cropCoefficientKc: number = 0.6; // Crop transpiration modifier (Tomato stage Kc)

    constructor(pgClient: Client) {
        this.pgClient = pgClient;
        this.startGrowthClock();
    }

    /**
     * Start the accelerated growth simulator clock.
     * 1 virtual day is simulated every 20 seconds.
     */
    private startGrowthClock() {
        setInterval(async () => {
            const now = Date.now();
            const elapsedDays = 1; // 1 day elapsed in twin time
            
            this.state.crop_growth_stage = (this.state.crop_growth_stage + elapsedDays) % 120; // 120-day tomato crop cycle
            
            // Adjust Kc based on growth stage
            if (this.state.crop_growth_stage < 30) {
                this.cropCoefficientKc = 0.6; // Initial stage
            } else if (this.state.crop_growth_stage < 75) {
                this.cropCoefficientKc = 1.15; // Mid-stage (active fruiting)
            } else {
                this.cropCoefficientKc = 0.8; // Late stage/harvest
            }

            // Run simulation tick
            this.runSimulationTick();
            
            // Persist the twin state in PostgreSQL
            await this.saveTwinState();
            
            this.lastSimulationTime = now;
        }, 20000);
    }

    /**
     * Synchronize the Digital Twin state with physical telemetry readings.
     * Updates the twin state using real sensor readings.
     */
    public async syncWithPhysical(telemetry: {
        soil_moisture: number;
        temperature: number;
        humidity: number;
        pump_status: boolean;
        flow_rate: number;
    }) {
        // Calculate Evapotranspiration ET0: Hargreaves equation simplified
        // ET0 = 0.0023 * (Temp + 17.8) * (1 - Humid/100) * SolarRad
        // Assume nominal solar radiation of 280 W/m^2 for daylight
        const solarRad = 280;
        const et0 = 0.0023 * (telemetry.temperature + 17.8) * (1.0 - telemetry.humidity / 100.0) * (solarRad / 10.0);
        this.state.calculated_evapotranspiration = parseFloat(Math.max(0.5, et0).toFixed(2));

        // Twin moisture uses physical sensor moisture directly for sync
        this.state.simulated_soil_moisture = telemetry.soil_moisture;

        // Health Score modification based on physical stress
        // Optimal moisture is between 40% and 75%
        if (telemetry.soil_moisture < 35.0) {
            // Under-watered stress
            this.state.simulated_health_score -= 1.0;
        } else if (telemetry.soil_moisture > 80.0) {
            // Over-watered/Saturated stress (root rot risk)
            this.state.simulated_health_score -= 0.5;
        } else {
            // Recovery in optimal range
            this.state.simulated_health_score += 0.5;
        }
        this.state.simulated_health_score = Math.max(0, Math.min(100, parseFloat(this.state.simulated_health_score.toFixed(1))));

        await this.saveTwinState();
        console.log(`[DIGITAL TWIN SYNCED] Sync successful. Twin Health: ${this.state.simulated_health_score}%, Crop Day: ${this.state.crop_growth_stage}`);
    }

    /**
     * Run simulated physical state predictions (if no telemetry arrived)
     */
    private runSimulationTick() {
        // Moisture drains due to evapotranspiration Kc * ET0
        const waterLoss = this.cropCoefficientKc * this.state.calculated_evapotranspiration * 0.5; // Scaled
        this.state.simulated_soil_moisture = Math.max(10.0, this.state.simulated_soil_moisture - waterLoss);
        this.state.simulated_soil_moisture = parseFloat(this.state.simulated_soil_moisture.toFixed(2));
        
        // Crop health suffers if moisture dries out in simulation
        if (this.state.simulated_soil_moisture < 25.0) {
            this.state.simulated_health_score = Math.max(10.0, this.state.simulated_health_score - 2.0);
        }
        this.state.simulated_health_score = parseFloat(this.state.simulated_health_score.toFixed(1));
    }

    private async saveTwinState() {
        if (this.useMockDb) {
            console.log(`[MOCK DT] Saved virtual twin state. Crop Stage: Day ${this.state.crop_growth_stage}, Health: ${this.state.simulated_health_score}%`);
            return;
        }
        try {
            const query = `
                INSERT INTO dt_states 
                (farm_id, crop_growth_stage, simulated_soil_moisture, simulated_health_score, calculated_evapotranspiration) 
                VALUES ($1, $2, $3, $4, $5)
            `;
            await this.pgClient.query(query, [
                this.state.farm_id,
                this.state.crop_growth_stage,
                this.state.simulated_soil_moisture,
                this.state.simulated_health_score,
                this.state.calculated_evapotranspiration
            ]);
        } catch (err: any) {
            console.error('[DIGITAL TWIN] Database persistence error:', err.message);
        }
    }

    public getLatestState(): DigitalTwinState {
        return this.state;
    }
}
