import 'dotenv/config';
import { createApp } from './app.js';
import { seed } from './db/seed.js';
import { getJwtSecret } from './middleware/auth.js';

getJwtSecret(); // fail fast in production when JWT_SECRET is missing
seed(); // idempotent: safe on every boot, seeds demo data on a fresh database

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';
const app = createApp();
app.listen(port, host, () => {
  console.log(`[foliohaus] API listening on http://${host}:${port}`);
});
