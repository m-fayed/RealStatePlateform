// Idempotent seed: creates a missing administrator and listings for an empty demo.
// Run with: npm run seed
//
// Requires ADMIN_EMAIL and a strong ADMIN_PASSWORD; see server/SECURITY.md.

import 'dotenv/config';
import bcrypt from 'bcryptjs';
import process from 'node:process';
import { randomBytes } from 'node:crypto';
import { validateAdminConfig } from '../src/lib/security.js';
import prisma from '../src/lib/prisma.js';

const ADMIN_PHONE = process.env.ADMIN_PHONE || '+201000000000';
const ADMIN_NAME = process.env.ADMIN_NAME || 'Platform Admin';

async function main() {
  const { email, password } = validateAdminConfig();
  const hash = await bcrypt.hash(password, 10);

  const admin = await prisma.$transaction(async (tx) => {
    const admin = await tx.user.upsert({
    where: { phone: ADMIN_PHONE },
    update: {},
    create: {
      name: ADMIN_NAME,
      email,
      phone: ADMIN_PHONE,
      password: hash,
      role: 'admin',
      status: 'active',
    },
    });

    if (await tx.listing.count() === 0) {
      let broker = await tx.user.findFirst({ where: { role: 'broker', status: 'active' } });
      if (!broker) {
        // Never overwrite an existing account that happens to use the demo phone.
        const phone = '+200000000000';
        if (await tx.user.findUnique({ where: { phone } })) {
          throw new Error('Demo broker phone is already in use; no existing account was changed.');
        }
        broker = await tx.user.create({
          data: {
            name: 'مكتب عقاري التجريبي',
            phone,
            password: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
            role: 'broker',
            status: 'active',
            adLicense: 'DEMO-BROKER',
          },
        });
      }

      await tx.listing.createMany({
        data: [
          {
            title: 'شقة للبيع في التجمع الخامس',
            propertyType: 'apartment', offerType: 'sale', price: 4500000,
            city: 'القاهرة', area: 'التجمع الخامس', sizeSqm: 160, rooms: 3, floor: 2,
            images: JSON.stringify(['/demo/tagamo3-living.jpg', '/demo/tagamo3-bedroom.jpg']),
            description: 'إعلان تجريبي لشقة واسعة بثلاث غرف بالقرب من الخدمات في التجمع الخامس.',
          },
          {
            title: 'شقة للإيجار في سموحة',
            propertyType: 'apartment', offerType: 'rent', price: 18000,
            city: 'الإسكندرية', area: 'سموحة', sizeSqm: 120, rooms: 2, floor: 4,
            images: JSON.stringify(['/demo/smouha-living.jpg', '/demo/smouha-kitchen.jpg']),
            description: 'إعلان تجريبي لشقة بغرفتين في سموحة، بسعر إيجار شهري.',
          },
          {
            title: 'فيلا للبيع في الشيخ زايد',
            propertyType: 'villa', offerType: 'sale', price: 12500000,
            city: 'الجيزة', area: 'الشيخ زايد', sizeSqm: 300, rooms: 5,
            images: JSON.stringify(['/demo/zayed-villa.jpg', '/demo/zayed-terrace.jpg']),
            description: 'إعلان تجريبي لفيلا بخمس غرف وحديقة خاصة في الشيخ زايد.',
          },
        ].map((listing, index) => ({
          ...listing,
          brokerId: broker.id,
          adLicenseNo: `DEMO-${index + 1}`,
          status: 'active',
          moderationStatus: 'approved',
          approvedAt: new Date(),
        })),
      });
      console.log('Created 3 demo listings.');
    }

    return admin;
  });

  console.log('Admin ready:');
  console.log(`  phone:    ${admin.phone}`);
  console.log(`  id:       ${admin.id}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
