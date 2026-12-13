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
const DEMO_ADMIN_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_BROKER_ID = '00000000-0000-4000-8000-000000000002';
const DEMO_LISTING_IDS = [
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000005',
];
const DEMO_BROKER_PHONE = '+200000000000';
const DEMO_PENDING_BROKER_ID = '00000000-0000-4000-8000-000000000006';
const DEMO_PENDING_BROKER_PHONE = '+200000000001';
const DEMO_PENDING_LISTING_ID = '00000000-0000-4000-8000-000000000007';

async function main() {
  const { email, password } = validateAdminConfig();
  const hash = await bcrypt.hash(password, 10);

  const admin = await prisma.$transaction(async (tx) => {
    const admin = await tx.user.upsert({
    where: { phone: ADMIN_PHONE },
    update: {},
    create: {
      id: DEMO_ADMIN_ID,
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
        if (await tx.user.findUnique({ where: { phone: DEMO_BROKER_PHONE } })) {
          throw new Error('Demo broker phone is already in use; no existing account was changed.');
        }
        broker = await tx.user.create({
          data: {
            id: DEMO_BROKER_ID,
            name: 'مكتب عقاري التجريبي',
            phone: DEMO_BROKER_PHONE,
            password: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
            role: 'broker',
            status: 'active',
            adLicense: 'DEMO-BROKER',
          },
        });
      }

      if ([ADMIN_PHONE, DEMO_BROKER_PHONE].includes(DEMO_PENDING_BROKER_PHONE)) {
        throw new Error('Demo pending broker phone conflicts with an existing demo account phone.');
      }
      await tx.user.create({
        data: {
          id: DEMO_PENDING_BROKER_ID,
          name: 'مسوق عقاري تجريبي قيد المراجعة',
          phone: DEMO_PENDING_BROKER_PHONE,
          password: await bcrypt.hash(randomBytes(32).toString('hex'), 10),
          role: 'broker',
          status: 'pending',
          adLicense: 'DEMO-PENDING-BROKER',
        },
      });

      await tx.listing.createMany({
        data: [
          {
            id: DEMO_LISTING_IDS[0],
            title: 'شقة للبيع في التجمع الخامس',
            propertyType: 'apartment', offerType: 'sale', price: 4500000,
            city: 'القاهرة', area: 'التجمع الخامس', sizeSqm: 160, rooms: 3, floor: 2,
            images: JSON.stringify(['/demo/tagamo3-living.jpg', '/demo/tagamo3-bedroom.jpg']),
            description: 'إعلان تجريبي لشقة واسعة بثلاث غرف بالقرب من الخدمات في التجمع الخامس.',
          },
          {
            id: DEMO_LISTING_IDS[1],
            title: 'شقة للإيجار في سموحة',
            propertyType: 'apartment', offerType: 'rent', price: 18000,
            city: 'الإسكندرية', area: 'سموحة', sizeSqm: 120, rooms: 2, floor: 4,
            images: JSON.stringify(['/demo/smouha-living.jpg', '/demo/smouha-kitchen.jpg']),
            description: 'إعلان تجريبي لشقة بغرفتين في سموحة، بسعر إيجار شهري.',
          },
          {
            id: DEMO_LISTING_IDS[2],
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
      await tx.listing.create({
        data: {
          id: DEMO_PENDING_LISTING_ID,
          brokerId: broker.id,
          title: 'شقة تجريبية جديدة بانتظار المراجعة',
          propertyType: 'apartment',
          offerType: 'sale',
          price: 3200000,
          city: 'القاهرة',
          area: 'مدينة نصر',
          sizeSqm: 135,
          rooms: 3,
          images: JSON.stringify(['/demo/tagamo3-living.jpg']),
          adLicenseNo: 'DEMO-4',
          description: 'إعلان تجريبي جديد بانتظار مراجعة الإدارة قبل ظهوره للزوار.',
          status: 'active',
          moderationStatus: 'pending',
          approvedAt: null,
        },
      });
      console.log('Created 3 approved demo listings and 1 pending demo listing.');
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
