// payment.js - ESP32 Weight verification and payment processing

let currentTotalAmount = 0;
let weightPollingInterval = null;

// Check if ESP32 weight sensor is connected
async function checkSensorStatus() {
  try {
    const res = await fetch('/api/verify/sensor-status', { credentials: 'include' });
    const data = await res.json();
    return data.connected === true;
  } catch {
    return false;
  }
}

// Get live weight from ESP32
async function getLiveWeight() {
  try {
    const res = await fetch('/api/verify/live-weight', { credentials: 'include' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Tare (zero) the scale
async function tareScale() {
  try {
    const res = await fetch('/api/verify/tare', {
      method: 'POST',
      credentials: 'include'
    });
    const data = await res.json();
    if (data.success) {
      showToast('⚖️ Scale tared to zero!', 'success');
    } else {
      showToast('Failed to tare scale', 'danger');
    }
  } catch {
    showToast('ESP32 not reachable', 'danger');
  }
}

// Start polling live weight and display it
function startWeightPolling() {
  const display = document.getElementById('liveWeightDisplay');
  const indicator = document.getElementById('sensorIndicator');
  if (!display) return;

  weightPollingInterval = setInterval(async () => {
    const reading = await getLiveWeight();
    if (reading) {
      display.textContent = `${reading.weight_grams}g`;
      display.style.color = reading.stable ? '#00b894' : '#fdcb6e';
      if (indicator) {
        indicator.style.background = '#00b894';
        indicator.title = 'ESP32 Connected';
      }
    } else {
      display.textContent = 'Sensor offline';
      display.style.color = '#d63031';
      if (indicator) {
        indicator.style.background = '#d63031';
        indicator.title = 'ESP32 Disconnected';
      }
    }
  }, 1000);
}

function stopWeightPolling() {
  if (weightPollingInterval) {
    clearInterval(weightPollingInterval);
    weightPollingInterval = null;
  }
}

// Main function - Proceed to exit with ESP32 weight verification
async function proceedToExit() {
  // Check sensor first
  const sensorOk = await checkSensorStatus();
  
  if (!sensorOk) {
    // Fallback: let user know ESP32 is not connected
    const manual = confirm(
      '⚠️ ESP32 weight sensor is not connected!\n\n' +
      'Make sure:\n' +
      '1. ESP32 is powered on\n' +
      '2. ESP32 is connected to the same WiFi\n' +
      '3. ESP32_WEIGHT_SENSOR_URL is set correctly in .env\n\n' +
      'Click OK to retry, or Cancel to skip verification.'
    );
    
    if (manual) {
      return proceedToExit(); // Retry
    }
    // Skip verification - go straight to payment
    try {
      const cartRes = await fetch('/api/cart', { credentials: 'include' });
      const cartData = await cartRes.json();
      const totalAmount = cartData.items.reduce((sum, i) => sum + (i.price * i.quantity), 0);
      currentTotalAmount = totalAmount;
      document.getElementById('modalAmount').innerText = `₹${currentTotalAmount.toFixed(2)}`;
      const paymentModal = new bootstrap.Modal(document.getElementById('paymentModal'));
      paymentModal.show();
    } catch (err) {
      alert('Error loading cart');
    }
    return;
  }

  // ESP32 is connected - show verification UI
  showToast('⚖️ Reading weight from basket sensor...', 'success');

  try {
    const res = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });
    const data = await res.json();

    if (res.status === 503) {
      alert('⚠️ ' + (data.error || 'Weight sensor not available'));
      return;
    }

    if (data.verified) {
      showToast(`✅ Weight verified! Expected: ${data.expectedWeight}g, Measured: ${data.measuredWeight}g`, 'success');
      currentTotalAmount = data.totalAmount;
      document.getElementById('modalAmount').innerText = `₹${currentTotalAmount.toFixed(2)}`;
      const paymentModal = new bootstrap.Modal(document.getElementById('paymentModal'));
      paymentModal.show();
    } else {
      alert(
        `❌ Weight Mismatch!\n\n` +
        `Expected: ${data.expectedWeight}g\n` +
        `Measured: ${data.measuredWeight}g\n` +
        `Difference: ${data.difference}g\n\n` +
        `${data.message}`
      );
    }
  } catch (err) {
    alert('Verification failed. Check ESP32 connection and try again.');
  }
}

async function processCardPayment() {
  const cardNumber = document.getElementById('cardNumber').value.trim();
  const expiry = document.getElementById('cardExpiry').value.trim();
  const cvv = document.getElementById('cardCvv').value.trim();
  
  if (!cardNumber || !expiry || !cvv) {
    alert('Please fill all card details');
    return;
  }
  
  try {
    const res = await fetch('/api/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include'
    });
    const data = await res.json();
    
    if (data.success) {
      bootstrap.Modal.getInstance(document.getElementById('paymentModal')).hide();
      document.getElementById('cardNumber').value = '';
      document.getElementById('cardExpiry').value = '';
      document.getElementById('cardCvv').value = '';
      stopWeightPolling();
      window.location.href = `/success.html?id=${data.transactionId}&amount=${data.amount}`;
    } else {
      alert('Payment failed. Please try again.');
    }
  } catch (err) {
    console.error(err);
    alert('Payment processing error');
  }
}

// Initialize sensor status check on page load
document.addEventListener('DOMContentLoaded', async () => {
  const sensorOk = await checkSensorStatus();
  const indicator = document.getElementById('sensorIndicator');
  if (indicator) {
    indicator.style.background = sensorOk ? '#00b894' : '#d63031';
    indicator.title = sensorOk ? 'ESP32 Connected' : 'ESP32 Disconnected';
  }
  if (sensorOk) startWeightPolling();
});
