import express from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] || 3000);
const SESSION_SECRET = process.env['SESSION_SECRET'] || crypto.randomBytes(32).toString('hex');
const IS_PROD = process.env['NODE_ENV'] === 'production';

// Ephemeral in-memory rate limiter for auth endpoints (prevents brute force)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxAttempts = 20, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt && /^[a-f0-9]{32}$/.test(existingSalt)
    ? existingSalt
    : crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, salt: string, storedHash: string): boolean {
  if (!password || !salt || !storedHash) return false;
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(storedHash)) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface SessionPayload {
  userId: string;
  username: string;
  role: 'admin' | 'teacher' | 'parent';
  displayName: string;
  linkedEntityId?: string;
  exp: number;
}

function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 12 * 60 * 60 * 1000, // 12-hour session
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Server-side scrypt password hashing (never store plaintext passwords)
  app.post('/api/auth/hash', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`hash:${ip}`, 60, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
      return;
    }
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }
    const result = hashPassword(password);
    res.json(result);
  });

  // Server-side constant-time password verification + signed ephemeral session token
  app.post('/api/auth/verify', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`verify:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many login attempts. Please try again in a minute.' });
      return;
    }
    const { password, salt, hash, user } = req.body ?? {};
    if (typeof password !== 'string' || typeof salt !== 'string' || typeof hash !== 'string') {
      res.status(400).json({ error: 'Invalid verification payload.' });
      return;
    }
    const valid = verifyPassword(password, salt, hash);
    if (!valid) {
      res.json({ valid: false });
      return;
    }
    if (user && typeof user.userId === 'string' && typeof user.username === 'string' && ['admin', 'teacher', 'parent'].includes(user.role)) {
      const token = signSessionToken({
        userId: user.userId,
        username: user.username,
        role: user.role,
        displayName: typeof user.displayName === 'string' ? user.displayName : user.username,
        linkedEntityId: typeof user.linkedEntityId === 'string' ? user.linkedEntityId : '',
      });
      res.json({ valid: true, token });
      return;
    }
    res.json({ valid: true });
  });

  app.post('/api/auth/session/issue', (req, res) => {
    const { userId, username, role, displayName, linkedEntityId } = req.body ?? {};
    if (typeof userId !== 'string' || typeof username !== 'string' || !['admin', 'teacher', 'parent'].includes(role)) {
      res.status(400).json({ error: 'Invalid session request.' });
      return;
    }
    const token = signSessionToken({
      userId,
      username,
      role,
      displayName: typeof displayName === 'string' ? displayName : username,
      linkedEntityId: typeof linkedEntityId === 'string' ? linkedEntityId : '',
    });
    res.json({ token });
  });

  app.get('/api/auth/verify', (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ valid: false });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ valid: false });
      return;
    }
    res.json({ valid: true, session: payload });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EduCore School ERP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
