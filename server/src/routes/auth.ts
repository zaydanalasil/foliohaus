import { Router, type Request, type Response, type NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/index.js';
import { ApiError, ok, publicUser } from '../lib.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { loginSchema, profileSchema, registerSchema } from '../schemas.js';

const router = Router();

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes and try again.' } } });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Please wait a few minutes and try again.' } } });
const registerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many registration attempts. Please wait a few minutes and try again.' } } });

router.use(authLimiter);

router.post('/register', registerLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = registerSchema.parse(req.body);
    const db = getDb();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(body.email);
    if (existing) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with that email already exists.');
    const hash = await bcrypt.hash(body.password, 12);
    const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, \'customer\')')
      .run(body.name, body.email, hash);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    const pub = publicUser(user as never);
    ok(res, { token: signToken({ id: pub.id, email: pub.email, role: pub.role }), user: pub }, 201);
  } catch (err) { next(err); }
});

router.post('/login', loginLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = loginSchema.parse(req.body);
    const db = getDb();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(body.email) as Record<string, unknown> | undefined;
    if (!user || !(await bcrypt.compare(body.password, String(user.password_hash)))) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    const pub = publicUser(user as never);
    ok(res, { token: signToken({ id: pub.id, email: pub.email, role: pub.role }), user: pub });
  } catch (err) { next(err); }
});

router.get('/me', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = getDb().prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.id) as Record<string, unknown> | undefined;
    if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'Account not found.');
    ok(res, publicUser(user as never));
  } catch (err) { next(err); }
});

router.patch('/me', requireAuth, (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = profileSchema.parse(req.body);
    const db = getDb();
    if (body.name !== undefined) {
      db.prepare('UPDATE users SET name = ?, updated_at = datetime(\'now\') WHERE id = ?').run(body.name, req.auth!.id);
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.id) as Record<string, unknown>;
    ok(res, publicUser(user as never));
  } catch (err) { next(err); }
});

export default router;
