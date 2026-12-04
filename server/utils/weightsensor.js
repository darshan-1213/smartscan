// Real weight sensor - fetches from ESP32 via HTTP
// Configure ESP32_WEIGHT_SENSOR_URL in .env (e.g., http://192.168.1.100/weight)

const http = require('http');

const ESP32_URL = process.env.ESP32_WEIGHT_SENSOR_URL || 'http://192.168.1.100/weight';
const ESP32_TARE_URL = ESP32_URL.replace('/weight', '/tare');
const ESP32_STATUS_URL = ESP32_URL.replace('/weight', '/status');

function fetchJson(url, method = 'GET', timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, timeout: timeoutMs }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`Invalid JSON from ESP32: ${data}`));
        }
      });
    });
    req.on('error', (err) => reject(new Error(`ESP32 unreachable at ${url}: ${err.message}`)));
    req.on('timeout', () => { req.destroy(); reject(new Error('ESP32 request timed out')); });
    req.end();
  });
}

async function getWeightReading() {
  try {
    const data = await fetchJson(ESP32_URL);
    if (data.error) throw new Error(data.error);
    return {
      weight_grams: Math.round(data.weight_grams),
      stable: data.stable || false,
      raw: data
    };
  } catch (err) {
    console.error('Weight sensor error:', err.message);
    throw err;
  }
}

async function tareScale() {
  try {
    const data = await fetchJson(ESP32_TARE_URL, 'POST');
    return data;
  } catch (err) {
    console.error('Tare error:', err.message);
    throw err;
  }
}

async function getSensorStatus() {
  try {
    const data = await fetchJson(ESP32_STATUS_URL);
    return { connected: true, ...data };
  } catch (err) {
    return { connected: false, error: err.message };
  }
}

module.exports = { getWeightReading, tareScale, getSensorStatus };
