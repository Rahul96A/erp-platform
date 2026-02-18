import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database...');

  const passwordHash = await bcrypt.hash('Admin1234!', 12);

  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo-company' },
    update: {},
    create: {
      name: 'Demo Company',
      slug: 'demo-company',
      subscription: {
        create: {
          plan: 'PRO',
          status: 'ACTIVE',
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      },
      users: {
        create: {
          email: 'admin@demo.com',
          passwordHash,
          firstName: 'Admin',
          lastName: 'User',
          role: 'ADMIN',
        },
      },
    },
    include: { users: true },
  });

  console.log(`Tenant created: ${tenant.slug}`);
  console.log(`Admin user: admin@demo.com / Admin1234!`);

  // Sample customers
  await prisma.customer.createMany({
    data: [
      { tenantId: tenant.id, firstName: 'Alice', lastName: 'Johnson', email: 'alice@example.com', company: 'TechCorp', city: 'San Francisco', country: 'US' },
      { tenantId: tenant.id, firstName: 'Bob', lastName: 'Smith', email: 'bob@example.com', company: 'DesignCo', city: 'New York', country: 'US' },
    ],
    skipDuplicates: true,
  });

  // Sample leads
  await prisma.lead.createMany({
    data: [
      { tenantId: tenant.id, firstName: 'Charlie', lastName: 'Brown', email: 'charlie@prospect.com', status: 'NEW', source: 'Website' },
      { tenantId: tenant.id, firstName: 'Diana', lastName: 'Prince', email: 'diana@prospect.com', status: 'QUALIFIED', company: 'StartupXYZ' },
    ],
    skipDuplicates: true,
  });

  // Sample products
  await prisma.product.createMany({
    data: [
      { tenantId: tenant.id, sku: 'LAPTOP-001', name: 'Business Laptop', unitPrice: 1299.99, stockQuantity: 50, lowStockAlert: 5 },
      { tenantId: tenant.id, sku: 'MONITOR-001', name: '4K Monitor', unitPrice: 399.99, stockQuantity: 8, lowStockAlert: 10 },
    ],
    skipDuplicates: true,
  });

  console.log('Seed complete!');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
