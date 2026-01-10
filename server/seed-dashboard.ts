import { db } from "./db";
import { 
  orders, 
  orderItems, 
  wipInventory, 
  shelfInventory,
  productSkus,
  products,
  salesChannels
} from "@shared/schema";
import { sql } from "drizzle-orm";

export async function seedDashboardData() {
  console.log("Seeding dashboard data...");

  const existingProducts = await db.select().from(products);
  if (existingProducts.length === 0) {
    console.log("No products found. Skipping dashboard seed.");
    return;
  }

  const productSkusList = await db.select().from(productSkus);
  if (productSkusList.length === 0) {
    console.log("No product SKUs found. Skipping dashboard seed.");
    return;
  }

  const existingOrders = await db.select().from(orders).limit(1);
  if (existingOrders.length > 0) {
    console.log("Dashboard data already exists. Skipping seed.");
    return;
  }

  const channels = [...salesChannels];
  const statuses = ['pending', 'processing', 'completed', 'completed', 'completed'];

  const customerNames = [
    'Andi Wijaya', 'Siti Rahayu', 'Budi Santoso', 'Dewi Lestari', 'Rizky Pratama',
    'Ayu Kartini', 'Hendra Kusuma', 'Maya Putri', 'Agus Setiawan', 'Rina Wati',
    'Dian Purnama', 'Bayu Nugroho', 'Lia Permata', 'Fajar Hidayat', 'Nita Sari',
    'Rudi Hartono', 'Wulan Cahyani', 'Yoga Prasetyo', 'Indah Melati', 'Arif Rahman',
    'Sarah Chen', 'Michael Tan', 'Emma Wong', 'David Lee', 'Jessica Lim',
    'Kevin Ng', 'Michelle Ong', 'Bryan Koh', 'Amanda Teo', 'Ryan Goh',
    'Putri Handayani', 'Ahmad Fauzi', 'Nurul Aisyah', 'Bambang Suryadi', 'Mega Wulandari',
    'Eko Prasetyo', 'Fitri Maharani', 'Gilang Ramadhan', 'Hani Safitri', 'Irwan Hakim',
    'Joko Widodo', 'Kartika Dewi', 'Lukman Hakim', 'Mira Anggraini', 'Nanda Putra',
    'Oktavia Sari', 'Pandu Wibowo', 'Qori Amalia', 'Reza Pahlevi', 'Sinta Maharani'
  ];

  const sampleOrders: {
    orderNumber: string;
    channel: string;
    status: string;
    totalAmount: number;
    customerName: string;
    orderDate: Date;
    completedAt: Date | null;
  }[] = [];

  for (let i = 0; i < 50; i++) {
    const daysAgo = Math.floor(Math.random() * 90);
    const orderDate = new Date();
    orderDate.setDate(orderDate.getDate() - daysAgo);
    
    const status = statuses[Math.floor(Math.random() * statuses.length)];
    const channel = channels[Math.floor(Math.random() * channels.length)];
    
    sampleOrders.push({
      orderNumber: `ORD-${Date.now()}-${i}`,
      channel,
      status,
      totalAmount: Math.floor(Math.random() * 500000) + 50000,
      customerName: customerNames[i % customerNames.length],
      orderDate,
      completedAt: status === 'completed' ? new Date(orderDate.getTime() + Math.random() * 3 * 24 * 60 * 60 * 1000) : null,
    });
  }

  for (const order of sampleOrders) {
    const [newOrder] = await db.insert(orders).values(order).returning();
    
    const itemCount = Math.floor(Math.random() * 3) + 1;
    for (let j = 0; j < itemCount; j++) {
      const randomSku = productSkusList[Math.floor(Math.random() * productSkusList.length)];
      await db.insert(orderItems).values({
        orderId: newOrder.id,
        productSkuId: randomSku.id,
        quantity: Math.floor(Math.random() * 5) + 1,
        unitPrice: Math.floor(Math.random() * 100000) + 25000,
      });
    }
  }

  console.log("Created 50 sample orders with items");

  const wipItems: {
    productSkuId: number;
    quantity: number;
    batchNumber: string;
    startedAt: Date;
    expectedCompletionAt: Date;
    notes: string;
  }[] = [];

  for (let i = 0; i < 15; i++) {
    const randomSku = productSkusList[Math.floor(Math.random() * productSkusList.length)];
    const startedAt = new Date();
    startedAt.setDate(startedAt.getDate() - Math.floor(Math.random() * 7));
    
    const expectedCompletionAt = new Date(startedAt);
    expectedCompletionAt.setDate(expectedCompletionAt.getDate() + Math.floor(Math.random() * 14) + 3);

    wipItems.push({
      productSkuId: randomSku.id,
      quantity: Math.floor(Math.random() * 50) + 10,
      batchNumber: `WIP-${Date.now()}-${i}`,
      startedAt,
      expectedCompletionAt,
      notes: `Production batch ${i + 1}`,
    });
  }

  await db.insert(wipInventory).values(wipItems);
  console.log("Created 15 WIP inventory items");

  const shelfItems: {
    productSkuId: number;
    quantity: number;
    location: string;
    lastRestockedAt: Date;
  }[] = [];

  const locations = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'];

  for (let i = 0; i < productSkusList.length; i++) {
    const sku = productSkusList[i];
    const lastRestockedAt = new Date();
    lastRestockedAt.setDate(lastRestockedAt.getDate() - Math.floor(Math.random() * 30));

    shelfItems.push({
      productSkuId: sku.id,
      quantity: Math.floor(Math.random() * 100) + 5,
      location: locations[i % locations.length],
      lastRestockedAt,
    });
  }

  await db.insert(shelfInventory).values(shelfItems);
  console.log(`Created ${productSkusList.length} shelf inventory items`);

  console.log("Dashboard data seeding complete!");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDashboardData()
    .then(() => {
      console.log("Seeding finished.");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Seeding failed:", err);
      process.exit(1);
    });
}
