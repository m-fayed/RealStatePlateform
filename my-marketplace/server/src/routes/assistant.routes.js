import { isIP } from 'node:net';
import { Router } from 'express';
import { listAssistantListings } from '../controllers/assistant.controller.js';
import { createRateLimit } from '../lib/security.js';

const router = Router();
const searchLimiter = createRateLimit({
  limit: 60,
  windowMs: 15 * 60 * 1000,
  keyFn(req) {
    if (process.env.VERCEL !== '1') return req.ip;
    const ip = req.get('x-real-ip');
    return ip && isIP(ip) ? ip : req.ip;
  },
});

router.get('/listings', searchLimiter, listAssistantListings);

export default router;
