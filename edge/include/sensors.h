#ifndef SENSORS_H
#define SENSORS_H

#include <Arduino.h>
#include <DHT.h>
#include "config.h"

// Instantiate DHT
DHT dht(PIN_DHT, DHTTYPE);

// Volatile variable for flow sensor pulse counting (interrupt driven)
volatile uint32_t flowPulseCountCount = 0;
uint32_t lastFlowTime = 0;
float flowRateLPM = 0.0;
float totalVolumeLiters = 0.0;

// Interrupt Service Routine (ISR) for flow pulses
void IRAM_ATTR pulseCounterISR() {
    flowPulseCountCount++;
}

// Struct to hold processed sensor readings
struct SensorData {
    float soilMoisture;     // Percentage (%)
    float temperature;      // Celsius (C)
    float humidity;         // Percentage (%)
    float waterLevel;       // Percentage (%)
    float flowRate;         // Liters Per Minute (L/m)
    float totalWaterUsed;   // Liters (L)
};

// Rolling average variables for smoothing noise
float avgSoilMoisture = 50.0;
float avgWaterLevel = 100.0;
const float alpha = 0.15; // Filter coefficient for Exponential Moving Average (EMA)

void initSensors() {
    dht.begin();
    pinMode(PIN_SOIL_MOISTURE, INPUT);
    pinMode(PIN_WATER_LEVEL, INPUT);
    pinMode(PIN_WATER_FLOW, INPUT_PULLUP);
    
    // Attach interrupt to flow sensor pin (rising edge)
    attachInterrupt(digitalPinToInterrupt(PIN_WATER_FLOW), pulseCounterISR, RISING);
    lastFlowTime = millis();
}

SensorData readSensors() {
    SensorData data;

    // Read Raw Soil Moisture (0-4095 on ESP32 ADC)
    int rawMoisture = analogRead(PIN_SOIL_MOISTURE);
    // Standard mapping: 4095 is completely dry, ~1500 is fully saturated in water
    float calcMoisture = map(rawMoisture, 4095, 1500, 0, 100);
    calcMoisture = constrain(calcMoisture, 0.0, 100.0);
    
    // Apply Exponential Moving Average filter
    avgSoilMoisture = (alpha * calcMoisture) + ((1.0 - alpha) * avgSoilMoisture);
    data.soilMoisture = avgSoilMoisture;

    // Read DHT22
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    
    // Fallback/validation checks
    data.temperature = isnan(t) ? 25.0 : t;
    data.humidity = isnan(h) ? 60.0 : h;

    // Read Reservoir Water Level (ADC)
    int rawLevel = analogRead(PIN_WATER_LEVEL);
    float calcLevel = map(rawLevel, 0, 4095, 0, 100); // map to %
    calcLevel = constrain(calcLevel, 0.0, 100.0);
    
    avgWaterLevel = (alpha * calcLevel) + ((1.0 - alpha) * avgWaterLevel);
    data.waterLevel = avgWaterLevel;

    // Calculate flow rate
    uint32_t now = millis();
    uint32_t duration = now - lastFlowTime;
    if (duration >= 1000) { // Calculate every 1 second
        // Pulse frequency (Hz) = pulses / seconds
        // For standard flow meters: Flow rate (L/min) = frequency / 7.5
        noInterrupts();
        uint32_t pulses = flowPulseCountCount;
        flowPulseCountCount = 0; // Reset pulse count
        interrupts();

        float seconds = duration / 1000.0;
        float hz = pulses / seconds;
        flowRateLPM = hz / 7.5; // Flow rate in L/min
        
        // Add to total volume: L/min * (minutes duration)
        totalVolumeLiters += flowRateLPM * (seconds / 60.0);
        lastFlowTime = now;
    }

    data.flowRate = flowRateLPM;
    data.totalWaterUsed = totalVolumeLiters;

    return data;
}

#endif // SENSORS_H
