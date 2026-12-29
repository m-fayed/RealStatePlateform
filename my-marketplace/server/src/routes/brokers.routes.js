import { Router } from 'express';
import { getBrokerProfile } from '../controllers/brokers.controller.js';
import { brokerContactAccess } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/:id', brokerContactAccess, getBrokerProfile);

export default router;
