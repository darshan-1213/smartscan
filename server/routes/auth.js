const express = require('express');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const {
  createUser,
  findUserByUsername,
  findUserById,
  findUserByContact,
  updatePasswordByContact
} = require('../models/user');
const { getDb } = require('../models/db');

const router = express.Router();
const OTP_TTL_MS = 5 * 60 * 1000;

function generateOtp() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function hashOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizePhone(phone) {
  const input = String(phone || '').trim();
  if (!input) return '';

  let normalized = input.replace(/[\s()-]/g, '');
  if (normalized.startsWith('00')) normalized = `+${normalized.slice(2)}`;

  if (!normalized.startsWith('+')) {
    const defaultCountryCode = String(process.env.OTP_DEFAULT_COUNTRY_CODE || '').trim();
    const digits = normalized.replace(/\D/g, '').replace(/^0+/, '');

    if (!digits) return '';
    normalized = defaultCountryCode ? `${defaultCountryCode}${digits}` : digits;
  }

  if (normalized.startsWith('+')) {
    return `+${normalized.slice(1).replace(/\D/g, '')}`;
  }

  return normalized.replace(/\D/g, '');
}

function normalizeContact(contact, type) {
  return type === 'phone' ? normalizePhone(contact) : normalizeEmail(contact);
}

function validateContact(contact, type) {
  if (type === 'phone') {
    return /^\+[1-9]\d{7,14}$/.test(contact);
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
}

async function saveOtp(contact, type, purpose, otp) {
  const db = await getDb();
  await db.run('DELETE FROM otp_codes WHERE contact = ? AND type = ? AND purpose = ?', [contact, type, purpose]);
  await db.run(
    'INSERT INTO otp_codes (contact, type, purpose, otp_hash, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)',
    [contact, type, purpose, hashOtp(otp), Date.now() + OTP_TTL_MS]
  );
}

async function consumeOtp(contact, type, purpose, otp) {
  const db = await getDb();
  const record = await db.get(
    `SELECT * FROM otp_codes
     WHERE contact = ? AND type = ? AND purpose = ? AND otp_hash = ? AND used = 0 AND expires_at > ?
     ORDER BY id DESC
     LIMIT 1`,
    [contact, type, purpose, hashOtp(otp), Date.now()]
  );

  if (!record) return false;

  await db.run('UPDATE otp_codes SET used = 1 WHERE id = ?', [record.id]);
  return true;
}

async function sendSmsOtp(phone, otp) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromPhone = process.env.TWILIO_PHONE_NUMBER;

  if (!accountSid || !authToken || !fromPhone) {
    throw new Error('SMS OTP is not configured. Add your Twilio settings in the .env file.');
  }

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      To: phone,
      From: fromPhone,
      Body: `Your SmartScan OTP is ${otp}. It will expire in 5 minutes.`
    })
  });

  const raw = await response.text();
  let data;

  try {
    data = JSON.parse(raw);
  } catch {
    data = { message: raw };
  }

  if (!response.ok) {
    throw new Error(data.message || 'Failed to send SMS OTP');
  }
}

async function createTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

async function sendEmailOtp(email, otp) {
  const transporter = await createTransporter();

  if (!transporter) {
    throw new Error('Email OTP is not configured. Add your SMTP settings in the .env file.');
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: 'Your SmartScan OTP',
    text: `Your SmartScan OTP is ${otp}. It expires in 5 minutes.`
  });
}

async function deliverOtp(contact, type, otp) {
  if (type === 'phone') {
    await sendSmsOtp(contact, otp);
    return;
  }
  await sendEmailOtp(contact, otp);
}

router.post('/register', async (req, res) => {
  try {
    const { username, email, phone, password, phoneOtp } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ error: 'Username, email and password are required' });
    }

    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizePhone(phone);

    if (!validateContact(normalizedEmail, 'email')) {
      return res.status(400).json({ error: 'Enter a valid email address' });
    }

    if (normalizedPhone) {
      if (!validateContact(normalizedPhone, 'phone')) {
        return res.status(400).json({ error: 'Enter phone with country code, for example +919876543210' });
      }

      if (!phoneOtp) {
        return res.status(400).json({ error: 'Verify your phone number with OTP before registering' });
      }

      const isPhoneOtpValid = await consumeOtp(normalizedPhone, 'phone', 'register', phoneOtp);
      if (!isPhoneOtpValid) {
        return res.status(400).json({ error: 'Phone OTP is invalid or expired' });
      }
    }

    await createUser(username, normalizedEmail, password, normalizedPhone || null);
    res.json({ success: true, message: 'Registration successful' });
  } catch (error) {
    if (error.message && error.message.includes('UNIQUE')) {
      return res.status(400).json({ error: 'Username, email, or phone already exists' });
    }

    console.error('Register error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/send-otp', async (req, res) => {
  try {
    const type = req.body?.type === 'phone' ? 'phone' : 'email';
    const purpose = String(req.body?.purpose || 'login').trim();
    const allowedPurposes = new Set(['register', 'login', 'reset']);

    if (!allowedPurposes.has(purpose)) {
      return res.status(400).json({ error: 'Invalid OTP request' });
    }

    const contact = normalizeContact(req.body?.contact, type);
    if (!contact || !validateContact(contact, type)) {
      return res.status(400).json({ error: type === 'phone' ? 'Enter a valid phone number with country code' : 'Enter a valid email address' });
    }

    if (purpose === 'register') {
      const existingUser = await findUserByContact(contact, type);
      if (existingUser) {
        return res.status(400).json({ error: `${type === 'phone' ? 'Phone number' : 'Email'} already exists` });
      }
    } else {
      const existingUser = await findUserByContact(contact, type);
      if (!existingUser) {
        return res.status(404).json({ error: `No account found for this ${type}` });
      }
    }

    const otp = generateOtp();
    await saveOtp(contact, type, purpose, otp);
    await deliverOtp(contact, type, otp);

    res.json({
      success: true,
      message: type === 'phone' ? 'OTP sent to your phone' : 'OTP sent to your email'
    });
  } catch (error) {
    console.error('Send OTP error:', error);
    res.status(500).json({ error: error.message || 'Failed to send OTP' });
  }
});

router.post('/otp-login', async (req, res) => {
  try {
    const type = req.body?.type === 'phone' ? 'phone' : 'email';
    const contact = normalizeContact(req.body?.contact, type);
    const otp = String(req.body?.otp || '').trim();

    if (!contact || otp.length !== 6) {
      return res.status(400).json({ error: 'Contact and 6-digit OTP are required' });
    }

    const isOtpValid = await consumeOtp(contact, type, 'login', otp);
    if (!isOtpValid) {
      return res.status(401).json({ error: 'Invalid or expired OTP' });
    }

    const user = await findUserByContact(contact, type);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    req.session.userId = user.id;
    req.session.username = user.username;
    res.json({ success: true, username: user.username });
  } catch (error) {
    console.error('OTP login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const type = req.body?.type === 'phone' ? 'phone' : 'email';
    const contact = normalizeContact(req.body?.contact, type);
    const otp = String(req.body?.otp || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!contact || otp.length !== 6 || !newPassword) {
      return res.status(400).json({ error: 'Contact, OTP, and new password are required' });
    }

    const isOtpValid = await consumeOtp(contact, type, 'reset', otp);
    if (!isOtpValid) {
      return res.status(401).json({ error: 'Invalid or expired OTP' });
    }

    const user = await findUserByContact(contact, type);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    await updatePasswordByContact(contact, type, newPassword);
    res.json({ success: true, message: 'Password reset successful' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }

    const user = await findUserByUsername(username);
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const hashed = crypto.createHash('sha256').update(password).digest('hex');
    if (user.password !== hashed) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    req.session.userId = user.id;
    req.session.username = user.username;
    res.json({ success: true, username: user.username });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.get('/check', (req, res) => {
  if (req.session.userId) {
    res.json({ authenticated: true, username: req.session.username, userId: req.session.userId });
  } else {
    res.json({ authenticated: false });
  }
});

router.get('/profile', async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Not authenticated' });
  try {
    const user = await findUserById(req.session.userId);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ username: user.username, email: user.email, phone: user.phone, createdAt: user.created_at });
  } catch (error) {
    console.error('Profile error:', error);
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.json({ success: true });
  });
});

module.exports = router;
