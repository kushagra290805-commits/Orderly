const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function seed() {
  console.log('Seeding database...');

  // Upsert platforms
  const platforms = [
    {
      name: 'Amazon',
      emailDomains: ['amazon.in', 'amazon.com', 'amazon.co.in'],
      senderPatterns: ['shipment@amazon', 'confirmation@amazon', 'order-update@amazon', 'no-reply@amazon'],
      color: '#FF9900',
      logoUrl: '/logos/amazon.svg',
    },
    {
      name: 'Flipkart',
      emailDomains: ['flipkart.com'],
      senderPatterns: ['noreply@flipkart.com', 'cs@flipkart.com', 'updates@flipkart.com'],
      color: '#2874F0',
      logoUrl: '/logos/flipkart.svg',
    },
    {
      name: 'Meesho',
      emailDomains: ['meesho.com'],
      senderPatterns: ['noreply@meesho.com', 'support@meesho.com', 'order@meesho.com'],
      color: '#570A57',
      logoUrl: '/logos/meesho.svg',
    },
    {
      name: 'Myntra',
      emailDomains: ['myntra.com'],
      senderPatterns: ['noreply@myntra.com', 'order@myntra.com', 'support@myntra.com'],
      color: '#FF3F6C',
      logoUrl: '/logos/myntra.svg',
    },
    {
      name: 'Snapdeal',
      emailDomains: ['snapdeal.com'],
      senderPatterns: ['noreply@snapdeal.com', 'order@snapdeal.com', 'info@snapdeal.com'],
      color: '#E40046',
      logoUrl: '/logos/snapdeal.svg',
    },
    {
      name: 'Ajio',
      emailDomains: ['ajio.com'],
      senderPatterns: ['noreply@ajio.com', 'customerservice@ajio.com'],
      color: '#3B3B3B',
      logoUrl: '/logos/ajio.svg',
    },
    {
      name: 'Nykaa',
      emailDomains: ['nykaa.com'],
      senderPatterns: ['noreply@nykaa.com', 'orders@nykaa.com', 'support@nykaa.com'],
      color: '#D4477C',
      logoUrl: '/logos/nykaa.svg',
    },
    {
      name: 'CRED',
      emailDomains: ['cred.club'],
      senderPatterns: ['no-reply@cred.club', 'hello@cred.club', 'notifications@cred.club'],
      color: '#1A1A2E',
      logoUrl: '/logos/cred.svg',
    },
  ];

  for (const platform of platforms) {
    await prisma.platform.upsert({
      where: { name: platform.name },
      update: platform,
      create: platform,
    });
    console.log(`  ✓ ${platform.name}`);
  }

  console.log('Seeding complete!');
}

seed()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
