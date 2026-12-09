<div align="center">

# 🛒 SmartScan

**Frictionless Smart Retail Checkout System**

[![Node.js](https://img.shields.io/badge/Node.js-Express-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![SQLite](https://img.shields.io/badge/Database-SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Stripe](https://img.shields.io/badge/Payments-Stripe-635BFF?style=for-the-badge&logo=stripe&logoColor=white)](https://stripe.com/)
[![ESP32](https://img.shields.io/badge/Hardware-ESP32%20Load%20Cell-E7352C?style=for-the-badge&logo=espressif&logoColor=white)](https://www.espressif.com/)

*Scan items, verify weight in real time, authenticate via OTP, and check out seamlessly.*

</div>

---

## ✨ Key Features

- **📷 Smart Barcode Scanning** — Fast barcode detection and normalization in the browser (`public/js/scanner.js`) with instant product lookup.
- **🔐 Dual-Channel OTP Authentication** — Real SMS OTP delivery via **Twilio** and optional Email OTP delivery via **Nodemailer (SMTP)**, backed by persistent SQLite sessions.
- **⚖️ Real-Time Weight & Fraud Verification** — Integrates with an **ESP32 + HX711 Load Cell** (`esp32/smartscan_loadcell.ino`) and server-side fraud checks (`server/middleware/fraudcheck.js`) to validate cart weight against scanned items.
- **🛍️ Live Cart & Checkout** — Add, update, and remove items in real time, with **Stripe** payment processing and digital receipt confirmation.
- **📊 Store Dashboard** — Dedicated dashboard (`public/dashboard.html`) for monitoring activity, transactions, and verification status.

---

## 🧰 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Node.js, Express, `express-session`, `connect-sqlite3`, `dotenv`, `cors` |
| **Database** | SQLite (`sqlite3`, `sqlite`) — `database/store.db` & `database/sessions.db` |
| **Frontend** | HTML5, CSS3, Vanilla JavaScript (`public/`) |
| **Payments** | Stripe (`stripe`) |
| **Messaging / OTP** | Twilio SMS, Nodemailer (SMTP) |
| **Hardware / IoT** | ESP32 + Load Cell (`esp32/smartscan_loadcell.ino`) |
| **Python Utility** | Flask, `flask-cors` (`app.py`, `requirements.txt`) |

---

## 📁 Project Structure

```text
smartscan/
├── app.py                        # Python Flask service
├── package.json                  # Node.js dependencies & scripts
├── requirements.txt              # Python dependencies
├── database/
│   ├── store.db                  # Main SQLite store database
│   └── sessions.db               # Session store database
├── esp32/
│   ├── smartscan_loadcell.ino    # ESP32 load cell firmware
│   └── README_ESP32_SETUP.md     # Hardware wiring & setup guide
├── public/
│   ├── index.html                # Main scanner & checkout UI
│   ├── login.html                # OTP login page
│   ├── dashboard.html            # Admin / store dashboard
│   ├── success.html              # Payment success & receipt page
│   ├── css/style.css             # Application styling
│   └── js/                       # Frontend logic (auth, cart, payment, scanner)
└── server/
    ├── index.js                  # Express server entry point
    ├── middleware/               # Auth & fraud-check middleware
    ├── models/                   # SQLite models (db, user, product, cart, transaction)
    ├── routes/                   # API routes (auth, scan, cart, payment, verify)
    └── utils/weightsensor.js     # Weight sensor integration helper
```

---

## 🚀 Getting Started

### 1. Prerequisites
- **Node.js** (v18+ recommended) & **npm**
- **Twilio Account** (for SMS OTP)
- **Stripe Account** (for payments, if testing live/test checkout)
- *(Optional)* **ESP32 + HX711 Load Cell** for hardware weight verification

### 2. Installation

```bash
# Clone the repository
git clone https://github.com/darshan-1213/smartscan.git
cd smartscan

# Install Node.js dependencies
npm install
```

### 3. Environment Configuration

Create or update the `.env` file in the project root with your credentials:

```env
# Twilio SMS OTP (Required for Phone OTP)
TWILIO_ACCOUNT_SID=your_twilio_account_sid
TWILIO_AUTH_TOKEN=your_twilio_auth_token
TWILIO_PHONE_NUMBER=your_twilio_phone_number
OTP_DEFAULT_COUNTRY_CODE=+91

# Email OTP via SMTP (Optional)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your_smtp_user
SMTP_PASS=your_smtp_password
SMTP_FROM=no-reply@example.com
```

### 4. Run the Application

```bash
# Start the server
npm start

# Or run in development mode with auto-reload
npm run dev
```

Open your browser and navigate to:
👉 **`http://localhost:3000`**

---

## ⚖️ ESP32 Load Cell Setup (Optional)

For hardware-backed weight verification, see the dedicated guide in [`esp32/README_ESP32_SETUP.md`](esp32/README_ESP32_SETUP.md) and flash [`esp32/smartscan_loadcell.ino`](esp32/smartscan_loadcell.ino) to your ESP32 board.

---

## 🧪 Sample Test Barcodes

The database comes preloaded with sample barcodes for quick testing:

| Barcode | Description |
| :--- | :--- |
| `8901234567890` | Sample Test Item 1 |
| `8901234567891` | Sample Test Item 2 |
| `8901234567892` | Sample Test Item 3 |

---

## 📝 Notes

- Phone OTP sends real SMS messages through **Twilio**.
- The barcode scanner uses enhanced detection and barcode normalization for reliable reads.
- Session state is persisted locally using SQLite (`database/sessions.db`).
