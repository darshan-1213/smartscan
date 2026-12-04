# SmartScan

## Setup in VS Code

1. Open this folder in VS Code.
2. Open a terminal in the project folder.
3. Run `npm install`.
4. Add your real credentials in `.env`:
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_PHONE_NUMBER`
   - `OTP_DEFAULT_COUNTRY_CODE` (example: `+91`)
5. Optional for email OTP: add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
6. Run `npm start`.
7. Open `http://localhost:3000`.

## Notes

- Phone OTP now sends real SMS through Twilio.
- The scanner now uses stronger barcode detection and barcode normalization.
- Sample test barcodes already included:
  - 8901234567890
  - 8901234567891
  - 8901234567892
