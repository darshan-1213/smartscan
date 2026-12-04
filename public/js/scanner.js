// scanner.js - Real barcode scanner (scan only, no product creation)

let codeReader = null;
let isScanning = false;
let lastScannedCode = null;
let lastScanTime = 0;
const SCAN_COOLDOWN_MS = 3000;

function getScannerStatusElement() {
  return document.getElementById('scannerStatus');
}

function setScannerStatus(message, state) {
  const statusDiv = getScannerStatusElement();
  if (!statusDiv) return;
  statusDiv.innerHTML = message;
  statusDiv.className = `scanner-status ${state}`;
}

function isIgnorableScanError(error) {
  return error && ['NotFoundException', 'ChecksumException', 'FormatException'].includes(error.name);
}

async function startScanner() {
  const videoElement = document.getElementById('video');

  if (isScanning) {
    showToast('Scanner already running', 'warning');
    return;
  }

  if (!videoElement) {
    setScannerStatus('<i class="fas fa-exclamation-triangle"></i> Video element not found', 'inactive');
    return;
  }

  try {
    if (typeof ZXing === 'undefined') {
      setScannerStatus('<i class="fas fa-spinner fa-spin"></i> Loading scanner library...', 'scanning');
      setTimeout(() => startScanner(), 800);
      return;
    }

    setScannerStatus('<i class="fas fa-spinner fa-spin"></i> Starting camera...', 'scanning');

    const hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
      ZXing.BarcodeFormat.EAN_13,
      ZXing.BarcodeFormat.EAN_8,
      ZXing.BarcodeFormat.UPC_A,
      ZXing.BarcodeFormat.UPC_E,
      ZXing.BarcodeFormat.CODE_128,
      ZXing.BarcodeFormat.CODE_39,
      ZXing.BarcodeFormat.QR_CODE
    ]);
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);

    codeReader = new ZXing.BrowserMultiFormatReader(hints);
    codeReader.timeBetweenDecodingAttempts = 200;

    const constraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    };

    await codeReader.decodeFromConstraints(constraints, videoElement, async (result, error) => {
      if (result) {
        const barcode = String(result.getText() || '').trim();
        const now = Date.now();

        if (!barcode) return;
        if (lastScannedCode === barcode && now - lastScanTime < SCAN_COOLDOWN_MS) return;

        lastScannedCode = barcode;
        lastScanTime = now;

        setScannerStatus(`<i class="fas fa-check-circle"></i> Scanned: <strong>${barcode}</strong>`, 'active');
        await handleScannedBarcode(barcode);

        setTimeout(() => {
          if (isScanning) {
            setScannerStatus('<i class="fas fa-camera"></i> Scanner active. Point camera at barcode.', 'active');
          }
        }, 1500);
        return;
      }

      if (error && !isIgnorableScanError(error)) {
        console.error('Scanner decode error:', error);
      }
    });

    isScanning = true;
    setScannerStatus('<i class="fas fa-camera"></i> Scanner active. Point camera at barcode.', 'active');
    showToast('Scanner ready. Point the camera at a barcode.', 'success');
  } catch (error) {
    console.error('Scanner start error:', error);
    setScannerStatus(`<i class="fas fa-exclamation-triangle"></i> ${error.message || 'Camera access failed'}`, 'inactive');
    showToast('Could not access the camera. Please allow camera permission.', 'danger');
    isScanning = false;
    codeReader = null;
  }
}

async function handleScannedBarcode(barcode) {
  try {
    const response = await fetch('/api/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ barcode: String(barcode || '').trim() }),
      credentials: 'include'
    });

    const data = await response.json();

    if (response.ok && data.success) {
      showToast(`✓ Added: ${data.product.name} - ₹${data.product.price}`, 'success');
      loadCart();
      updateCartBadge();
      return;
    }

    showToast(data.error || 'Product not found in database', 'danger');
  } catch (error) {
    console.error('Barcode request error:', error);
    showToast('Network error while checking barcode', 'danger');
  }
}

function stopScanner() {
  if (codeReader) {
    try {
      codeReader.reset();
    } catch (error) {
      console.error('Stop scanner error:', error);
    }
  }

  codeReader = null;
  isScanning = false;

  const videoElement = document.getElementById('video');
  if (videoElement) {
    const stream = videoElement.srcObject;
    if (stream && typeof stream.getTracks === 'function') {
      stream.getTracks().forEach((track) => track.stop());
    }
    videoElement.srcObject = null;
  }

  setScannerStatus('<i class="fas fa-info-circle"></i> Scanner stopped. Click Start Scanner to resume.', 'inactive');
  showToast('Scanner stopped', 'info');
}

async function addManualProduct() {
  const input = document.getElementById('manualBarcode');
  const barcode = String(input?.value || '').trim();

  if (!barcode) {
    showToast('Please enter a barcode number', 'warning');
    return;
  }

  await handleScannedBarcode(barcode);
  if (input) input.value = '';
}

function showToast(msg, type) {
  const toast = document.getElementById('toast');
  if (toast) {
    toast.textContent = msg;
    toast.style.background = type === 'danger' ? '#dc3545' : type === 'warning' ? '#ffc107' : type === 'info' ? '#17a2b8' : '#28a745';
    toast.style.color = type === 'warning' ? '#333' : 'white';
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
  }
}

function updateCartBadge() {
  if (typeof updateSidebarCartBadge === 'function') {
    updateSidebarCartBadge();
  }
}

window.addManualProduct = addManualProduct;
window.startScanner = startScanner;
window.stopScanner = stopScanner;
