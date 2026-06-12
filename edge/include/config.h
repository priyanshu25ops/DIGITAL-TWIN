#ifndef CONFIG_H
#define CONFIG_H

// WiFi Configuration
#define WIFI_SSID "SmartAgri_WiFi"
#define WIFI_PASSWORD "FarmSecurePass123"

// MQTT Broker Configuration (pointing to Fog Broker local IP)
#define MQTT_BROKER "192.168.1.100" // Will be overridden or configured locally
#define MQTT_PORT 1883
#define MQTT_CLIENT_ID "ESP32_Edge_Zone1"

// MQTT Topics
#define TOPIC_TELEMETRY "farm/zone1/sensors"
#define TOPIC_COMMANDS "farm/zone1/actuators"
#define TOPIC_ALERTS "farm/zone1/alerts"

// Hardware Pin Definitions
#define PIN_SOIL_MOISTURE 34  // ADC Pin for soil moisture sensor
#define PIN_DHT 23            // DHT22 Pin
#define DHTTYPE DHT22         // DHT 22 (AM2302)
#define PIN_WATER_LEVEL 35    // Analog pin for water level sensor
#define PIN_WATER_FLOW 19     // Digital pin for pulse-based flow meter
#define PIN_PUMP_RELAY 22     // GPIO pin for relay controlling the pump

// Irrigation Autopilot Thresholds
#define MOISTURE_THRESHOLD_DRY 35.0  // Under 35% triggers automatic watering
#define MOISTURE_THRESHOLD_WET 65.0  // Stop watering if moisture reaches 65%
#define WATER_LEVEL_CRITICAL 15.0    // Trigger warning if reservoir water level < 15%

// Telemetry interval (ms)
#define TELEMETRY_INTERVAL 10000

#endif // CONFIG_H
