import { Router } from 'express';
import {
  listListings,
  countNewListings,
  getListing,
  createListing,
  updateListing,
  deleteListing,
  boostListing,
  boostIneligible,
  listMyListings,
  changeListingStatus,
} from '../controllers/listings.controller.js';
import { brokerContactAccess, requireAuth, requireRole } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', brokerContactAccess, listListings);
router.get('/new-count', countNewListings);
router.get('/mine', requireAuth, requireRole('broker'), listMyListings);
router.get('/:id', brokerContactAccess, getListing);
router.post('/', requireAuth, requireRole('broker'), createListing);
router.put('/:id', requireAuth, requireRole('broker'), updateListing);
router.patch('/:id/status', requireAuth, requireRole('broker'), changeListingStatus);
router.delete('/:id', requireAuth, requireRole('broker'), deleteListing);
const requireBoostAuth = (req, res, next) => requireAuth(req, res, next, boostIneligible);
router.post('/:id/boost', requireBoostAuth, requireRole('broker'), boostListing);

export default router;
