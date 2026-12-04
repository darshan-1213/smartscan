from flask import Flask, request, jsonify, send_from_directory, session
from flask_cors import CORS
import sqlite3
import uuid
import hashlib
import functools
import os
import random
import time
import urllib.parse
import urllib.request
import base64
import smtplib
from email.mime.text import MIMEText
from datetime import timedelta


def load_dotenv_file(filename='.env'):
    if not os.path.exists(filename):
        return
    with open(filename, 'r', encoding='utf-8') as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, value = line.split('=', 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value


load_dotenv_file()

app = Flask(__name__, static_folder='public', static_url_path='')
app.secret_key = os.environ.get('FLASK_SECRET_KEY', 'your-secret-key-change-this-in-production')
app.config['SESSION_COOKIE_HTTPONLY'] = True
app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(days=7)
CORS(app, supports_credentials=True, origins=['http://localhost:3000'])

DB_PATH = 'store.db'
OTP_TTL_SECONDS = 300


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def normalize_email(email):
    return (email or '').strip().lower()


def normalize_phone(phone):
    phone = (phone or '').strip()
    if not phone:
        return ''

    normalized = ''.join(ch for ch in phone if ch.isdigit() or ch == '+')
    if normalized.startswith('00'):
        normalized = '+' + normalized[2:]

    if not normalized.startswith('+'):
        default_cc = os.environ.get('OTP_DEFAULT_COUNTRY_CODE', '+91').strip()
        digits = ''.join(ch for ch in normalized if ch.isdigit()).lstrip('0')
        normalized = f'{default_cc}{digits}' if digits else ''
    else:
        normalized = '+' + ''.join(ch for ch in normalized[1:] if ch.isdigit())

    return normalized


def normalize_contact(contact, kind):
    return normalize_phone(contact) if kind == 'phone' else normalize_email(contact)


def is_valid_contact(contact, kind):
    if kind == 'phone':
        return contact.startswith('+') and 8 <= len(contact) <= 16 and contact[1:].isdigit()
    return '@' in contact and '.' in contact.split('@')[-1]


def hash_value(value):
    return hashlib.sha256(str(value).encode()).hexdigest()


def build_barcode_candidates(barcode):
    raw = str(barcode or '').strip()
    digits = ''.join(ch for ch in raw if ch.isdigit())
    candidates = []
    for item in [raw, digits]:
        if item and item not in candidates:
            candidates.append(item)
    if len(digits) == 12 and ('0' + digits) not in candidates:
        candidates.append('0' + digits)
    if len(digits) == 13 and digits.startswith('0') and digits[1:] not in candidates:
        candidates.append(digits[1:])
    return candidates


def send_sms_otp(phone, otp):
    sid = os.environ.get('TWILIO_ACCOUNT_SID', '').strip()
    token = os.environ.get('TWILIO_AUTH_TOKEN', '').strip()
    from_phone = os.environ.get('TWILIO_PHONE_NUMBER', '').strip()

    if not sid or not token or not from_phone:
        raise RuntimeError('SMS OTP is not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER in .env')

    payload = urllib.parse.urlencode({
        'To': phone,
        'From': from_phone,
        'Body': f'Your SmartScan OTP is {otp}. It expires in 5 minutes.'
    }).encode()
    req = urllib.request.Request(
        f'https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json',
        data=payload,
        headers={
            'Authorization': 'Basic ' + base64.b64encode(f'{sid}:{token}'.encode()).decode(),
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        method='POST'
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            response.read()
    except Exception as exc:
        raise RuntimeError(f'Failed to send SMS OTP: {exc}')


def send_email_otp(email, otp):
    host = os.environ.get('SMTP_HOST', '').strip()
    port = int(os.environ.get('SMTP_PORT', '587').strip() or '587')
    user = os.environ.get('SMTP_USER', '').strip()
    password = os.environ.get('SMTP_PASS', '').strip()
    sender = os.environ.get('SMTP_FROM', user).strip()

    if not host or not user or not password:
        raise RuntimeError('Email OTP is not configured. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM in .env')

    msg = MIMEText(f'Your SmartScan OTP is {otp}. It expires in 5 minutes.')
    msg['Subject'] = 'Your SmartScan OTP'
    msg['From'] = sender
    msg['To'] = email

    with smtplib.SMTP(host, port, timeout=20) as server:
        server.starttls()
        server.login(user, password)
        server.send_message(msg)


def send_real_otp(contact, kind, otp):
    if kind == 'phone':
        send_sms_otp(contact, otp)
    else:
        send_email_otp(contact, otp)


def save_otp(contact, kind, purpose, otp):
    conn = get_db()
    conn.execute('DELETE FROM otp_codes WHERE contact = ? AND kind = ? AND purpose = ?', (contact, kind, purpose))
    conn.execute(
        'INSERT INTO otp_codes (contact, kind, purpose, otp_hash, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)',
        (contact, kind, purpose, hash_value(otp), int(time.time()) + OTP_TTL_SECONDS)
    )
    conn.commit()
    conn.close()


def consume_otp(contact, kind, purpose, otp):
    conn = get_db()
    record = conn.execute(
        'SELECT * FROM otp_codes WHERE contact = ? AND kind = ? AND purpose = ? AND otp_hash = ? AND used = 0 AND expires_at > ? ORDER BY id DESC LIMIT 1',
        (contact, kind, purpose, hash_value(otp), int(time.time()))
    ).fetchone()

    if not record:
        conn.close()
        return False

    conn.execute('UPDATE otp_codes SET used = 1 WHERE id = ?', (record['id'],))
    conn.commit()
    conn.close()
    return True


def init_db():
    conn = get_db()
    conn.execute(
        'CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT, password TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)'
    )

    columns = {row['name'] for row in conn.execute('PRAGMA table_info(users)').fetchall()}
    if 'phone' not in columns:
        conn.execute('ALTER TABLE users ADD COLUMN phone TEXT')

    conn.execute('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL AND phone != ""')
    conn.execute(
        'CREATE TABLE IF NOT EXISTS otp_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, contact TEXT NOT NULL, kind TEXT NOT NULL, purpose TEXT NOT NULL, otp_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, used INTEGER DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)'
    )
    conn.execute(
        'CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, barcode TEXT UNIQUE, name TEXT, price REAL, weight_grams INTEGER, image TEXT)'
    )
    conn.execute(
        'CREATE TABLE IF NOT EXISTS cart (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, product_id INTEGER, barcode TEXT, name TEXT, price REAL, weight_grams INTEGER, quantity INTEGER DEFAULT 1, added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (user_id) REFERENCES users(id))'
    )
    conn.execute(
        'CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, transaction_id TEXT UNIQUE, user_id INTEGER, total_amount REAL, total_weight INTEGER, status TEXT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)'
    )

    sample_products = [
        ('8901234567890', 'Fresh Milk 1L', 60, 1050, '🥛'),
        ('8901234567891', 'Whole Wheat Bread', 40, 400, '🍞'),
        ('8901234567892', 'Basmati Rice 1kg', 80, 1000, '🍚'),
        ('8901234567893', 'Coca Cola 500ml', 35, 550, '🥤'),
        ('8901234567894', 'Potato Chips', 20, 100, '🍟'),
        ('8901234567895', 'Lux Soap', 45, 150, '🧼'),
        ('8901234567896', 'Colgate Toothpaste', 85, 100, '🪥'),
        ('8901234567897', 'Organic Eggs 6pcs', 48, 360, '🥚'),
        ('8901234567898', 'Apple (1kg)', 120, 1000, '🍎'),
        ('8901234567899', 'Orange Juice 1L', 90, 1050, '🧃')
    ]
    for product in sample_products:
        conn.execute('INSERT OR IGNORE INTO products (barcode, name, price, weight_grams, image) VALUES (?, ?, ?, ?, ?)', product)

    conn.commit()
    conn.close()
    print('Database initialized')


def login_required(f):
    @functools.wraps(f)
    def decorated_function(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'Unauthorized'}), 401
        return f(*args, **kwargs)
    return decorated_function



# ===== ESP32 Weight Sensor Integration =====
ESP32_WEIGHT_URL = os.environ.get('ESP32_WEIGHT_SENSOR_URL', 'http://192.168.1.100/weight')

def esp32_fetch(path='', method='GET', timeout=5):
    base = ESP32_WEIGHT_URL.replace('/weight', '')
    url = base + '/' + path.lstrip('/') if path else ESP32_WEIGHT_URL
    req = urllib.request.Request(url, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            import json as _json
            return _json.loads(resp.read().decode())
    except Exception as exc:
        return None

def get_esp32_weight():
    data = esp32_fetch('/weight')
    if data and 'weight_grams' in data:
        return data
    return None

@app.route('/')
def login_page():
    return send_from_directory('public', 'login.html')


@app.route('/home')
def home():
    return send_from_directory('public', 'index.html')


@app.route('/dashboard')
def dashboard():
    return send_from_directory('public', 'dashboard.html')


@app.route('/success.html')
def success_page():
    return send_from_directory('public', 'success.html')


@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.json or {}
    username = (data.get('username') or '').strip()
    email = normalize_email(data.get('email'))
    password = data.get('password') or ''
    phone = normalize_phone(data.get('phone')) or None
    phone_otp = (data.get('phoneOtp') or '').strip()

    if not username or not email or not password:
        return jsonify({'error': 'All fields required'}), 400
    if not is_valid_contact(email, 'email'):
        return jsonify({'error': 'Enter a valid email address'}), 400
    if phone and not is_valid_contact(phone, 'phone'):
        return jsonify({'error': 'Enter phone with country code, for example +919876543210'}), 400
    if phone and not consume_otp(phone, 'phone', 'register', phone_otp):
        return jsonify({'error': 'Verify your phone number with OTP before registering'}), 400

    hashed = hash_value(password)
    conn = get_db()
    try:
        conn.execute('INSERT INTO users (username, email, phone, password) VALUES (?, ?, ?, ?)', (username, email, phone, hashed))
        conn.commit()
        conn.close()
        return jsonify({'success': True})
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({'error': 'Username, email or phone already exists'}), 400


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.json or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    conn = get_db()
    user = conn.execute('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)', (username, username)).fetchone()
    conn.close()
    if not user or user['password'] != hash_value(password):
        return jsonify({'error': 'Invalid credentials'}), 401
    session['user_id'] = user['id']
    session['username'] = user['username']
    return jsonify({'success': True, 'username': user['username']})


@app.route('/api/auth/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'success': True})


@app.route('/api/auth/check')
def check_auth():
    if 'user_id' in session:
        return jsonify({'authenticated': True, 'username': session.get('username')})
    return jsonify({'authenticated': False})


@app.route('/api/auth/send-otp', methods=['POST'])
def send_otp():
    data = request.json or {}
    kind = 'phone' if data.get('type') == 'phone' else 'email'
    purpose = (data.get('purpose') or 'login').strip()
    contact = normalize_contact(data.get('contact'), kind)

    if purpose not in {'register', 'login', 'reset'}:
        return jsonify({'error': 'Invalid OTP request'}), 400
    if not contact or not is_valid_contact(contact, kind):
        return jsonify({'error': 'Enter a valid phone number with country code' if kind == 'phone' else 'Enter a valid email address'}), 400

    conn = get_db()
    if kind == 'phone':
        user = conn.execute('SELECT * FROM users WHERE phone = ?', (contact,)).fetchone()
    else:
        user = conn.execute('SELECT * FROM users WHERE lower(email) = lower(?)', (contact,)).fetchone()
    conn.close()

    if purpose == 'register' and user:
        return jsonify({'error': 'Phone number already exists' if kind == 'phone' else 'Email already exists'}), 400
    if purpose in {'login', 'reset'} and not user:
        return jsonify({'error': f'No account found for this {kind}'}), 404

    otp = str(random.randint(100000, 999999))
    save_otp(contact, kind, purpose, otp)
    try:
        send_real_otp(contact, kind, otp)
    except Exception as exc:
        return jsonify({'error': str(exc)}), 500
    return jsonify({'success': True, 'message': 'OTP sent successfully'})


@app.route('/api/auth/otp-login', methods=['POST'])
def otp_login():
    data = request.json or {}
    kind = 'phone' if data.get('type') == 'phone' else 'email'
    contact = normalize_contact(data.get('contact'), kind)
    otp = (data.get('otp') or '').strip()

    if not consume_otp(contact, kind, 'login', otp):
        return jsonify({'error': 'Invalid or expired OTP'}), 401

    conn = get_db()
    if kind == 'email':
        user = conn.execute('SELECT * FROM users WHERE lower(email) = lower(?)', (contact,)).fetchone()
    else:
        user = conn.execute('SELECT * FROM users WHERE phone = ?', (contact,)).fetchone()
    conn.close()

    if not user:
        return jsonify({'error': 'No account found with this contact'}), 404

    session['user_id'] = user['id']
    session['username'] = user['username']
    return jsonify({'success': True, 'username': user['username']})


@app.route('/api/auth/reset-password', methods=['POST'])
def reset_password():
    data = request.json or {}
    kind = 'phone' if data.get('type') == 'phone' else 'email'
    contact = normalize_contact(data.get('contact'), kind)
    otp = (data.get('otp') or '').strip()
    new_password = data.get('newPassword', '')

    if not consume_otp(contact, kind, 'reset', otp):
        return jsonify({'error': 'Invalid or expired OTP'}), 401
    if len(new_password) < 6:
        return jsonify({'error': 'Password must be at least 6 characters'}), 400

    hashed = hash_value(new_password)
    conn = get_db()
    if kind == 'email':
        result = conn.execute('UPDATE users SET password = ? WHERE lower(email) = lower(?)', (hashed, contact))
    else:
        result = conn.execute('UPDATE users SET password = ? WHERE phone = ?', (hashed, contact))

    if result.rowcount == 0:
        conn.close()
        return jsonify({'error': 'No account found with this contact'}), 404

    conn.commit()
    conn.close()
    return jsonify({'success': True})


@app.route('/api/products')
def get_products():
    conn = get_db()
    products = conn.execute('SELECT * FROM products LIMIT 20').fetchall()
    conn.close()
    return jsonify([dict(p) for p in products])


@app.route('/api/products', methods=['POST'])
@login_required
def create_product():
    data = request.json
    barcode = data.get('barcode')
    name = data.get('name')
    price = data.get('price')
    weight_grams = data.get('weight_grams')
    image = data.get('image', '📦')

    if not all([barcode, name, price, weight_grams]):
        return jsonify({'error': 'Missing required fields'}), 400

    conn = get_db()
    try:
        conn.execute('INSERT INTO products (barcode, name, price, weight_grams, image) VALUES (?, ?, ?, ?, ?)', (barcode, name, price, weight_grams, image))
        conn.commit()
        conn.close()
        return jsonify({'success': True, 'message': 'Product added successfully'})
    except sqlite3.IntegrityError:
        conn.close()
        return jsonify({'error': 'Product with this barcode already exists'}), 400


@app.route('/api/scan', methods=['POST'])
@login_required
def scan_product():
    data = request.json or {}
    barcode = data.get('barcode')
    user_id = session['user_id']
    if not barcode:
        return jsonify({'error': 'Barcode required'}), 400

    candidates = build_barcode_candidates(barcode)
    placeholders = ','.join(['?'] * len(candidates))
    conn = get_db()
    product = conn.execute(f'SELECT * FROM products WHERE barcode IN ({placeholders}) LIMIT 1', candidates).fetchone()
    if not product:
        conn.close()
        return jsonify({'error': 'Product not found'}), 404

    existing = conn.execute('SELECT * FROM cart WHERE user_id = ? AND barcode = ?', (user_id, product['barcode'])).fetchone()
    if existing:
        conn.execute('UPDATE cart SET quantity = quantity + 1 WHERE user_id = ? AND barcode = ?', (user_id, product['barcode']))
    else:
        conn.execute('INSERT INTO cart (user_id, product_id, barcode, name, price, weight_grams, quantity) VALUES (?, ?, ?, ?, ?, ?, ?)', (user_id, product['id'], product['barcode'], product['name'], product['price'], product['weight_grams'], 1))
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'product': {'name': product['name'], 'price': product['price'], 'weight': product['weight_grams']}})


@app.route('/api/cart', methods=['GET'])
@login_required
def get_cart():
    user_id = session['user_id']
    conn = get_db()
    items = conn.execute('SELECT * FROM cart WHERE user_id = ? ORDER BY added_at DESC', (user_id,)).fetchall()
    cart_items = []
    total_price = 0
    total_weight = 0
    for item in items:
        cart_items.append({'id': item['id'], 'barcode': item['barcode'], 'name': item['name'], 'price': item['price'], 'weight_grams': item['weight_grams'], 'quantity': item['quantity']})
        total_price += item['price'] * item['quantity']
        total_weight += item['weight_grams'] * item['quantity']
    conn.close()
    return jsonify({'items': cart_items, 'totalPrice': total_price, 'totalWeight': total_weight})


@app.route('/api/cart/<int:item_id>', methods=['DELETE'])
@login_required
def remove_cart_item(item_id):
    user_id = session['user_id']
    conn = get_db()
    conn.execute('DELETE FROM cart WHERE id = ? AND user_id = ?', (item_id, user_id))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


@app.route('/api/cart/<int:item_id>', methods=['PUT'])
@login_required
def update_cart_item(item_id):
    data = request.json
    quantity = data.get('quantity', 0)
    user_id = session['user_id']
    conn = get_db()
    if quantity <= 0:
        conn.execute('DELETE FROM cart WHERE id = ? AND user_id = ?', (item_id, user_id))
    else:
        conn.execute('UPDATE cart SET quantity = ? WHERE id = ? AND user_id = ?', (quantity, item_id, user_id))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


@app.route('/api/verify', methods=['POST'])
@login_required
def verify_weight():
    data = request.json
    actual_weight = data.get('actualWeight', 0)
    user_id = session['user_id']
    conn = get_db()
    items = conn.execute('SELECT * FROM cart WHERE user_id = ?', (user_id,)).fetchall()
    if not items:
        conn.close()
        return jsonify({'error': 'Cart is empty'}), 400

    expected_weight = sum(item['weight_grams'] * item['quantity'] for item in items)
    conn.close()

    tolerance = expected_weight * 0.05
    difference = abs(expected_weight - actual_weight)
    if difference > tolerance:
        return jsonify({'verified': False, 'message': 'Weight mismatch! Please visit customer service.', 'expectedWeight': expected_weight, 'measuredWeight': actual_weight, 'difference': difference})

    total_amount = sum(item['price'] * item['quantity'] for item in items)
    return jsonify({'verified': True, 'message': 'Weight verified. Proceed to payment.', 'expectedWeight': expected_weight, 'measuredWeight': actual_weight, 'totalAmount': total_amount})


@app.route('/api/payment', methods=['POST'])
@login_required
def process_payment():
    user_id = session['user_id']
    conn = get_db()
    items = conn.execute('SELECT * FROM cart WHERE user_id = ?', (user_id,)).fetchall()
    if not items:
        conn.close()
        return jsonify({'error': 'Cart is empty'}), 400

    total_amount = sum(item['price'] * item['quantity'] for item in items)
    total_weight = sum(item['weight_grams'] * item['quantity'] for item in items)
    transaction_id = str(uuid.uuid4())

    conn.execute('INSERT INTO transactions (transaction_id, user_id, total_amount, total_weight, status) VALUES (?, ?, ?, ?, ?)', (transaction_id, user_id, total_amount, total_weight, 'completed'))
    conn.execute('DELETE FROM cart WHERE user_id = ?', (user_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'transactionId': transaction_id, 'amount': total_amount})


@app.route('/api/transactions')
@login_required
def get_transactions():
    user_id = session['user_id']
    conn = get_db()
    transactions = conn.execute('SELECT * FROM transactions WHERE user_id = ? ORDER BY created_at DESC', (user_id,)).fetchall()
    conn.close()
    return jsonify({'transactions': [dict(t) for t in transactions]})


if __name__ == '__main__':
    init_db()
    port = int(os.environ.get('PORT', 3000))
    print(f'SmartScan server running on http://localhost:{port}')
    app.run(host='0.0.0.0', port=port, debug=True)
