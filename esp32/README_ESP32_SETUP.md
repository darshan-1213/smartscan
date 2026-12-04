# ESP32 + HX711 Load Cell Setup Guide

## Hardware Required
- ESP32 DevKit V1 (or similar)
- HX711 Amplifier Module
- 5kg Load Cell
- Jumper Wires
- USB Cable for programming

## Wiring Diagram
```
Load Cell → HX711:
  Red    → E+
  Black  → E-
  White  → A+
  Green  → A-

HX711 → ESP32:
  VCC → 3.3V
  GND → GND
  DT  → GPIO 16
  SCK → GPIO 4
```

## Software Setup
1. Install [Arduino IDE](https://www.arduino.cc/en/software)
2. Add ESP32 board URL in Preferences:
   `https://dl.espressif.com/dl/package_esp32_index.json`
3. Install "ESP32" board from Board Manager
4. Install "HX711" library by Bogdan Necula from Library Manager
5. Open `smartscan_loadcell.ino`
6. Change `YOUR_WIFI_SSID` and `YOUR_WIFI_PASSWORD`
7. Select board: "ESP32 Dev Module"
8. Upload!

## Calibration
1. Open Serial Monitor (115200 baud)
2. Note the IP address printed
3. With nothing on the scale, send: `POST http://<IP>/tare`
4. Place a known weight (e.g., 500g water bottle)
5. Send: `POST http://<IP>/calibrate?known_weight=500`
6. Update `CALIBRATION_FACTOR` in the .ino file with the returned value

## Connect to SmartScan
In your `.env` file, set:
```
ESP32_WEIGHT_SENSOR_URL=http://<ESP32_IP>/weight
```
Make sure your computer and ESP32 are on the **same WiFi network**.

## API Endpoints (served by ESP32)
- `GET /weight` — Current weight in grams
- `POST /tare` — Zero the scale
- `POST /calibrate?known_weight=500` — Calibrate with known weight
- `GET /status` — Sensor status info
