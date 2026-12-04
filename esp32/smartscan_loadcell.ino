/*
 * SmartScan - ESP32 + HX711 Load Cell Weight Server
 * 
 * WIRING:
 *   HX711 DT  → ESP32 GPIO 16
 *   HX711 SCK → ESP32 GPIO 4
 *   HX711 VCC → ESP32 3.3V
 *   HX711 GND → ESP32 GND
 *   Load Cell wires → HX711 (E+, E-, A+, A-)
 *
 * SETUP:
 *   1. Install Arduino IDE
 *   2. Add ESP32 board: https://dl.espressif.com/dl/package_esp32_index.json
 *   3. Install library: "HX711" by Bogdan Necula (Library Manager)
 *   4. Set your WiFi SSID and password below
 *   5. Upload to ESP32
 *   6. Note the IP address from Serial Monitor
 *   7. Put that IP in your .env file as ESP32_WEIGHT_SENSOR_URL=http://<IP>/weight
 */

#include <WiFi.h>
#include <WebServer.h>
#include <HX711.h>

// ===== CONFIGURATION - CHANGE THESE =====
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// HX711 Pins
#define HX711_DT_PIN   16
#define HX711_SCK_PIN  4

// Calibration factor - adjust after calibration
// To calibrate: place a known weight (e.g., 1000g) and adjust this value
// until the reading matches. Start with 1.0 and tune from there.
float CALIBRATION_FACTOR = 420.0;

// Tare offset - set to 0, it auto-tares on boot
long TARE_OFFSET = 0;
// =========================================

HX711 scale;
WebServer server(80);

float currentWeight = 0.0;
bool sensorReady = false;
unsigned long lastReadTime = 0;
const unsigned long READ_INTERVAL = 200; // Read every 200ms

void setup() {
  Serial.begin(115200);
  Serial.println("\n=== SmartScan Weight Sensor ===");

  // Initialize HX711
  scale.begin(HX711_DT_PIN, HX711_SCK_PIN);
  Serial.println("Initializing load cell...");
  
  if (scale.is_ready()) {
    scale.set_scale(CALIBRATION_FACTOR);
    scale.tare(); // Reset to zero
    sensorReady = true;
    Serial.println("✓ Load cell ready and tared");
  } else {
    Serial.println("✗ HX711 not found! Check wiring.");
  }

  // Connect to WiFi
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to WiFi");
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n✓ WiFi connected!");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());
    Serial.print("Weight endpoint: http://");
    Serial.print(WiFi.localIP());
    Serial.println("/weight");
  } else {
    Serial.println("\n✗ WiFi connection failed!");
  }

  // HTTP endpoints
  server.on("/weight", HTTP_GET, handleWeight);
  server.on("/tare", HTTP_POST, handleTare);
  server.on("/calibrate", HTTP_POST, handleCalibrate);
  server.on("/status", HTTP_GET, handleStatus);
  
  // Enable CORS
  server.enableCORS(true);
  server.begin();
  Serial.println("HTTP server started on port 80");
}

void loop() {
  server.handleClient();

  // Read weight periodically
  if (sensorReady && millis() - lastReadTime > READ_INTERVAL) {
    if (scale.is_ready()) {
      currentWeight = scale.get_units(5); // Average of 5 readings
      if (currentWeight < 0) currentWeight = 0; // No negative weights
    }
    lastReadTime = millis();
  }
}

// GET /weight - Returns current weight in grams
void handleWeight() {
  if (!sensorReady) {
    server.send(503, "application/json", "{\"error\":\"Sensor not ready\",\"weight_grams\":0}");
    return;
  }

  String json = "{";
  json += "\"weight_grams\":" + String(currentWeight, 1) + ",";
  json += "\"unit\":\"grams\",";
  json += "\"stable\":" + String(isStable() ? "true" : "false") + ",";
  json += "\"timestamp\":" + String(millis());
  json += "}";

  server.send(200, "application/json", json);
}

// POST /tare - Zero out the scale (empty basket)
void handleTare() {
  if (sensorReady) {
    scale.tare();
    currentWeight = 0;
    server.send(200, "application/json", "{\"success\":true,\"message\":\"Scale tared to zero\"}");
  } else {
    server.send(503, "application/json", "{\"error\":\"Sensor not ready\"}");
  }
}

// POST /calibrate?known_weight=1000 - Calibrate with a known weight
void handleCalibrate() {
  if (!server.hasArg("known_weight")) {
    server.send(400, "application/json", "{\"error\":\"Provide known_weight parameter in grams\"}");
    return;
  }
  
  float knownWeight = server.arg("known_weight").toFloat();
  if (knownWeight <= 0) {
    server.send(400, "application/json", "{\"error\":\"known_weight must be positive\"}");
    return;
  }

  // Read raw value and compute calibration factor
  scale.set_scale(); // Reset to raw
  float rawValue = scale.get_units(10);
  CALIBRATION_FACTOR = rawValue / knownWeight;
  scale.set_scale(CALIBRATION_FACTOR);

  String json = "{\"success\":true,\"calibration_factor\":" + String(CALIBRATION_FACTOR, 4) + "}";
  server.send(200, "application/json", json);
  
  Serial.print("New calibration factor: ");
  Serial.println(CALIBRATION_FACTOR);
}

// GET /status - Sensor status
void handleStatus() {
  String json = "{";
  json += "\"sensor_ready\":" + String(sensorReady ? "true" : "false") + ",";
  json += "\"wifi_connected\":" + String(WiFi.status() == WL_CONNECTED ? "true" : "false") + ",";
  json += "\"ip\":\"" + WiFi.localIP().toString() + "\",";
  json += "\"calibration_factor\":" + String(CALIBRATION_FACTOR, 4) + ",";
  json += "\"uptime_ms\":" + String(millis());
  json += "}";
  server.send(200, "application/json", json);
}

// Check if weight reading is stable (not changing much)
bool isStable() {
  static float lastWeight = 0;
  static int stableCount = 0;
  
  if (abs(currentWeight - lastWeight) < 2.0) { // Within 2g
    stableCount++;
  } else {
    stableCount = 0;
  }
  lastWeight = currentWeight;
  return stableCount >= 3; // Stable for 3+ consecutive reads
}
