import { Router } from 'express';
import { listAssistantListings } from '../controllers/assistant.controller.js';
import { createRateLimit } from '../lib/security.js';

const router = Router();
const searchLimiter = createRateLimit({
  limit: 60,
  windowMs: 15 * 60 * 1000,
});

router.get('/listings', searchLimiter, listAssistantListings);

export default router;
