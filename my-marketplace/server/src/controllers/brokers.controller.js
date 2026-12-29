import prisma from '../lib/prisma.js';
import { serializeBrokerPublic, serializeListing } from '../lib/serializers.js';

// GET /api/brokers/:id — public broker profile + active listings.
// Only active brokers are visible; pending/rejected/suspended → 404.
export async function getBrokerProfile(req, res, next) {
  try {
    const { id } = req.params;

    const broker = await prisma.user.findFirst({
      where: { id, role: 'broker', status: 'active' },
      select: {
        id: true, name: true, status: true, adLicense: true, createdAt: true,
        phone: req.canViewBrokerPhone === true,
      },
    });
    if (!broker) {
      return res.status(404).json({ success: false, message: 'Broker not found' });
    }

    const listings = await prisma.listing.findMany({
      where: { brokerId: id, status: 'active', moderationStatus: 'approved' },
      orderBy: { createdAt: 'desc' },
    });

    const serialized = listings.map((listing) => serializeListing({ ...listing, broker }));

    res.json({
      success: true,
      broker: {
        ...serializeBrokerPublic(broker),
        active_listings_count: serialized.length,
        listings: serialized,
      },
    });
  } catch (err) {
    next(err);
  }
}
