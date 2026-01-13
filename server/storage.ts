import { 
  materials, 
  materialSkus,
  products, 
  productSkus, 
  materialConsumption,
  activityLogs,
  stockMovements,
  dailyStockSummary,
  channelOrders,
  channelProductSales,
  salesChannels,
  orders,
  orderItems,
  wipInventory,
  shelfInventory,

  type Material,
  type MaterialSku,
  type MaterialWithSkus, 
  type InsertMaterial, 
  type UpdateMaterial,
  type InsertMaterialSku,
  type UpdateMaterialSku,
  type Product,
  type ProductSku,
  type MaterialConsumption,
  type InsertProduct,
  type InsertProductSku,
  type InsertMaterialConsumption,
  type ActivityLog,
  type InsertActivityLog,
  type StockMovement,
  type InsertStockMovement,
  type DailyStockSummary,
  type InsertDailyStockSummary,
  type ChannelOrder,
  type Order,
  type OrderItem,
  type WipInventory,
  type ShelfInventory,
  type InsertOrder,
  type InsertOrderItem,
  type InsertWipInventory,
  type InsertShelfInventory,
} from "@shared/schema";
import { db } from "./db";
import { eq, like, desc, asc, sql } from "drizzle-orm";

export interface IStorage {
  // Material methods
  getMaterials(options?: { limit?: number; offset?: number }): Promise<MaterialWithSkus[]>;
  getMaterial(id: number): Promise<MaterialWithSkus | undefined>;
  createMaterial(material: InsertMaterial): Promise<Material>;
  updateMaterial(id: number, updates: UpdateMaterial): Promise<Material | undefined>;
  deleteMaterial(id: number): Promise<boolean>;
  searchMaterials(query: string): Promise<MaterialWithSkus[]>;
  getMaterialsByCategory(category: string): Promise<MaterialWithSkus[]>;
  getLowStockMaterials(): Promise<MaterialWithSkus[]>;
  getStockStats(): Promise<{ totalItems: number; lowStock: number; categories: number }>;
  
  // Material SKU methods
  getMaterialSkus(materialId: number): Promise<MaterialSku[]>;
  getMaterialSku(id: number): Promise<MaterialSku | undefined>;
  createMaterialSku(materialSku: InsertMaterialSku): Promise<MaterialSku>;
  updateMaterialSku(id: number, updates: UpdateMaterialSku): Promise<MaterialSku | undefined>;
  deleteMaterialSku(id: number): Promise<boolean>;
  getMaterialByAnySku(sku: string): Promise<{ material: Material; sku: MaterialSku } | undefined>;
  
  // Product methods
  getProducts(): Promise<Product[]>;
  getProduct(id: number): Promise<Product | undefined>;
  createProduct(product: InsertProduct): Promise<Product>;
  
  // Product SKU methods
  getProductSkus(): Promise<ProductSku[]>;
  getProductSkusByProduct(productId: number): Promise<ProductSku[]>;
  createProductSku(productSku: InsertProductSku): Promise<ProductSku>;
  
  // Material consumption methods
  getMaterialConsumption(): Promise<MaterialConsumption[]>;
  createMaterialConsumption(consumption: InsertMaterialConsumption): Promise<MaterialConsumption>;
  
  // Activity log methods
  getActivityLogs(): Promise<ActivityLog[]>;
  createActivityLog(log: InsertActivityLog): Promise<ActivityLog>;
  

  consumeMaterial(consumption: InsertMaterialConsumption): Promise<MaterialConsumption>;
  getMaterialRemainingQuantity(materialId: number): Promise<number>;
  getConsumptionByMaterial(materialId: number): Promise<MaterialConsumption[]>;
  
  // Stock movement methods
  getStockMovements(materialId?: number): Promise<StockMovement[]>;
  createStockMovement(movement: InsertStockMovement): Promise<StockMovement>;
  getDailyStockSummary(materialId: number, days?: number): Promise<DailyStockSummary[]>;
  getAggregatedDailyMovements(days?: number): Promise<{ date: string; totalInbound: number; totalOutbound: number }[]>;
  getProductMovementStats(days?: number): Promise<{
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    totalInbound: number;
    totalOutbound: number;
    netChange: number;
    priority: 'high' | 'normal';
    lastMovementAt: Date | null;
    sizes: {
      size: string;
      sku: string;
      inbound: number;
      outbound: number;
      netChange: number;
    }[];
  }[]>;
  
  getProductRestockData(): Promise<{
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    sizes: {
      size: string;
      sku: string;
      currentStock: number;
      restockQty: number;
    }[];
    totalCurrentStock: number;
    totalRestockQty: number;
    priority: 'critical' | 'low' | 'normal';
  }[]>;

  getChannelOrderStats(days?: number): Promise<{
    channel: string;
    totalOrders: number;
    totalRevenue: number;
    avgDailyOrders: number;
    trend: number;
    forecastedDemand: number;
  }[]>;

  getDailyChannelOrders(days?: number): Promise<{
    date: string;
    channels: { channel: string; orders: number; revenue: number }[];
    totalOrders: number;
  }[]>;

  getChannelProductSales(range: 'd' | 'w' | 'm'): Promise<{
    channel: string;
    totalQuantity: number;
    totalRevenue: number;
    forecast: number;
    products: {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      sku: string;
      size: string;
      quantity: number;
      revenue: number;
      forecast: number;
    }[];
  }[]>;

  // Dashboard methods
  getOrders(startDate?: Date, endDate?: Date): Promise<{
    orders: (Order & { 
      items: { 
        productSkuId: number;
        productName: string;
        size: string;
        quantity: number;
        unitPrice: number;
      }[];
    })[];
    summary: {
      totalOrders: number;
      pendingOrders: number;
      completedOrders: number;
      totalRevenue: number;
    };
  }>;

  getWipInventory(): Promise<{
    items: {
      id: number;
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      size: string;
      sku: string;
      quantity: number;
      batchNumber: string | null;
      productionType: string;
      vendorName: string | null;
      startedAt: Date | null;
      expectedCompletionAt: Date | null;
    }[];
    summary: {
      totalItems: number;
      totalQuantity: number;
    };
  }>;

  getShelfInventory(): Promise<{
    items: {
      id: number;
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      size: string;
      sku: string;
      quantity: number;
      location: string | null;
      lastRestockedAt: Date | null;
    }[];
    summary: {
      totalItems: number;
      totalQuantity: number;
    };
  }>;

  lookupProductLocation(productSkuId: number): Promise<{
    productId: number;
    productName: string;
    size: string;
    sku: string;
    wipQuantity: number;
    shelfQuantity: number;
    pendingOrderQuantity: number;
  } | null>;

  createOrder(order: InsertOrder): Promise<Order>;
  createOrderItem(item: InsertOrderItem): Promise<OrderItem>;
  createWipInventory(item: InsertWipInventory): Promise<WipInventory>;
  updateWipInventory(id: number, updates: Partial<InsertWipInventory>): Promise<WipInventory | undefined>;
  createShelfInventory(item: InsertShelfInventory): Promise<ShelfInventory>;
  updateShelfInventory(id: number, updates: Partial<InsertShelfInventory>): Promise<ShelfInventory | undefined>;
}

export class MemStorage implements IStorage {
  private materials: Map<number, Material>;
  private products: Map<number, Product>;
  private productSkus: Map<number, ProductSku>;
  private materialConsumption: Map<number, MaterialConsumption>;
  private currentMaterialId: number;
  private currentProductId: number;
  private currentProductSkuId: number;
  private currentConsumptionId: number;

  constructor() {
    this.materials = new Map();
    this.products = new Map();
    this.productSkus = new Map();
    this.materialConsumption = new Map();
    this.currentMaterialId = 1;
    this.currentProductId = 1;
    this.currentProductSkuId = 1;
    this.currentConsumptionId = 1;
    this.initializeSampleData();
  }

  private initializeSampleData() {
    // Add sample materials to demonstrate the new features
    const sampleMaterials = [
      {
        name: "Cotton Denim",
        description: "Premium quality cotton denim fabric",
        category: "Fabrics",
        quantity: 50,
        unit: "yards",
        sku: "FAB-COT-001",
        minStockLevel: 20,
        dateOfPurchase: new Date("2024-01-15"),
        supplierName: "Textile Mills Co.",
        totalYards: 100,
        usageForProduct: "Jeans Collection Spring 2024",
      },
      {
        name: "Silk Organza",
        description: "Luxurious silk organza for evening wear",
        category: "Fabrics",
        quantity: 15,
        unit: "yards",
        sku: "FAB-SIL-002",
        minStockLevel: 10,
        dateOfPurchase: new Date("2024-02-10"),
        supplierName: "Premium Silk Ltd",
        totalYards: 30,
        usageForProduct: "Evening Gown Collection",
      },
      {
        name: "Metal Buttons",
        description: "Antique brass metal buttons 15mm",
        category: "Buttons",
        quantity: 500,
        unit: "pieces",
        sku: "BUT-MET-003",
        minStockLevel: 100,
        dateOfPurchase: new Date("2024-01-20"),
        supplierName: "Button Factory Inc",
        totalYards: null,
        usageForProduct: "Blazer Collection",
      },
      {
        name: "Polyester Thread",
        description: "High strength polyester thread - Navy Blue",
        category: "Threads",
        quantity: 8,
        unit: "spools",
        sku: "THR-POL-004",
        minStockLevel: 12,
        dateOfPurchase: new Date("2024-02-05"),
        supplierName: "Thread Solutions",
        totalYards: null,
        usageForProduct: "General Production",
      },
    ];

    sampleMaterials.forEach((material) => {
      const id = this.currentMaterialId++;
      const now = new Date();
      const sampleMaterial = {
        ...material,
        id,
        createdAt: now,
        updatedAt: now,
      };
      this.materials.set(id, sampleMaterial);
    });

    // Add sample products
    const sampleProducts = [
      {
        name: "Black Ankle Pant",
        description: "Stylish black ankle pants for casual wear",
      },
      {
        name: "Evening Gown",
        description: "Elegant evening gown for special occasions",
      },
      {
        name: "Blazer",
        description: "Professional blazer for business attire",
      },
    ];

    sampleProducts.forEach((product) => {
      const id = this.currentProductId++;
      const now = new Date();
      const sampleProduct = {
        ...product,
        id,
        createdAt: now,
        updatedAt: now,
      };
      this.products.set(id, sampleProduct);
    });

    // Add sample product SKUs
    const sampleProductSkus = [
      { productId: 1, sku: "BAP-S-001", size: "S" },
      { productId: 1, sku: "BAP-M-001", size: "M" },
      { productId: 1, sku: "BAP-L-001", size: "L" },
      { productId: 2, sku: "EG-S-001", size: "S" },
      { productId: 2, sku: "EG-M-001", size: "M" },
      { productId: 3, sku: "BLZ-S-001", size: "S" },
      { productId: 3, sku: "BLZ-M-001", size: "M" },
    ];

    sampleProductSkus.forEach((productSku) => {
      const id = this.currentProductSkuId++;
      const now = new Date();
      const sampleProductSku = {
        ...productSku,
        id,
        createdAt: now,
        updatedAt: now,
      };
      this.productSkus.set(id, sampleProductSku);
    });
  }

  async getMaterials(options?: { limit?: number; offset?: number }): Promise<MaterialWithSkus[]> {
    let materials = Array.from(this.materials.values()).sort((a, b) => b.id - a.id);
    
    // Apply pagination if provided
    if (options?.offset) {
      materials = materials.slice(options.offset);
    }
    if (options?.limit) {
      materials = materials.slice(0, options.limit);
    }
    
    // Convert to MaterialWithSkus format (MemStorage doesn't have separate SKUs)
    return materials.map(m => ({ ...m, skus: [] }));
  }

  async getMaterial(id: number): Promise<Material | undefined> {
    return this.materials.get(id);
  }

  async getMaterialBySku(sku: string): Promise<Material | undefined> {
    return Array.from(this.materials.values()).find(
      (material) => material.sku === sku
    );
  }

  async createMaterial(insertMaterial: InsertMaterial): Promise<Material> {
    const id = this.currentMaterialId++;
    const now = new Date();
    const material: Material = {
      ...insertMaterial,
      id,
      description: insertMaterial.description || null,
      quantity: insertMaterial.quantity || 0,
      minStockLevel: insertMaterial.minStockLevel || 10,
      dateOfPurchase: insertMaterial.dateOfPurchase || null,
      supplierName: insertMaterial.supplierName || null,
      totalYards: insertMaterial.totalYards || null,
      usageForProduct: insertMaterial.usageForProduct || null,
      createdAt: now,
      updatedAt: now,
    };
    this.materials.set(id, material);
    return material;
  }

  async updateMaterial(id: number, updates: UpdateMaterial): Promise<Material | undefined> {
    const existing = this.materials.get(id);
    if (!existing) return undefined;

    const updated: Material = {
      ...existing,
      ...updates,
      description: updates.description !== undefined ? updates.description : existing.description,
      quantity: updates.quantity !== undefined ? updates.quantity : existing.quantity,
      minStockLevel: updates.minStockLevel !== undefined ? updates.minStockLevel : existing.minStockLevel,
      dateOfPurchase: updates.dateOfPurchase !== undefined ? updates.dateOfPurchase : existing.dateOfPurchase,
      supplierName: updates.supplierName !== undefined ? updates.supplierName : existing.supplierName,
      totalYards: updates.totalYards !== undefined ? updates.totalYards : existing.totalYards,
      usageForProduct: updates.usageForProduct !== undefined ? updates.usageForProduct : existing.usageForProduct,
      updatedAt: new Date(),
    };
    this.materials.set(id, updated);
    return updated;
  }

  async deleteMaterial(id: number): Promise<boolean> {
    return this.materials.delete(id);
  }

  async searchMaterials(query: string): Promise<Material[]> {
    const lowercaseQuery = query.toLowerCase();
    return Array.from(this.materials.values()).filter(
      (material) =>
        material.name.toLowerCase().includes(lowercaseQuery) ||
        material.description?.toLowerCase().includes(lowercaseQuery) ||
        material.sku.toLowerCase().includes(lowercaseQuery) ||
        material.category.toLowerCase().includes(lowercaseQuery)
    );
  }

  async getMaterialsByCategory(category: string): Promise<Material[]> {
    return Array.from(this.materials.values()).filter(
      (material) => material.category === category
    );
  }

  async getLowStockMaterials(): Promise<Material[]> {
    return Array.from(this.materials.values()).filter(
      (material) => material.quantity <= (material.minStockLevel || 10)
    );
  }

  async getStockStats(): Promise<{ totalItems: number; lowStock: number; categories: number }> {
    const materials = Array.from(this.materials.values());
    const lowStockMaterials = await this.getLowStockMaterials();
    const categories = new Set(materials.map(m => m.category));
    
    return {
      totalItems: materials.length,
      lowStock: lowStockMaterials.length,
      categories: categories.size,
    };
  }

  // Product methods
  async getProducts(): Promise<Product[]> {
    return Array.from(this.products.values()).sort((a, b) => b.id - a.id);
  }

  async getProduct(id: number): Promise<Product | undefined> {
    return this.products.get(id);
  }

  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const id = this.currentProductId++;
    const now = new Date();
    const product: Product = {
      ...insertProduct,
      id,
      description: insertProduct.description || null,
      createdAt: now,
      updatedAt: now,
    };
    this.products.set(id, product);
    return product;
  }

  // Product SKU methods
  async getProductSkus(): Promise<ProductSku[]> {
    return Array.from(this.productSkus.values()).sort((a, b) => b.id - a.id);
  }

  async getProductSkusByProduct(productId: number): Promise<ProductSku[]> {
    return Array.from(this.productSkus.values()).filter(
      (sku) => sku.productId === productId
    );
  }

  async createProductSku(insertProductSku: InsertProductSku): Promise<ProductSku> {
    const id = this.currentProductSkuId++;
    const now = new Date();
    const productSku: ProductSku = {
      ...insertProductSku,
      id,
      createdAt: now,
      updatedAt: now,
    };
    this.productSkus.set(id, productSku);
    return productSku;
  }

  // Material consumption methods
  async getMaterialConsumption(): Promise<MaterialConsumption[]> {
    return Array.from(this.materialConsumption.values()).sort((a, b) => b.id - a.id);
  }

  async consumeMaterial(insertConsumption: InsertMaterialConsumption): Promise<MaterialConsumption> {
    const id = this.currentConsumptionId++;
    const now = new Date();
    const consumption: MaterialConsumption = {
      ...insertConsumption,
      id,
      quantityProduced: insertConsumption.quantityProduced || 1,
      consumedAt: insertConsumption.consumedAt || now,
      createdAt: now,
      updatedAt: now,
    };
    
    // Update material quantity
    const material = this.materials.get(insertConsumption.materialId);
    if (material) {
      const totalUsed = insertConsumption.quantityUsed * (insertConsumption.quantityProduced || 1);
      material.quantity = Math.max(0, material.quantity - totalUsed);
      material.updatedAt = now;
      this.materials.set(material.id, material);
    }
    
    this.materialConsumption.set(id, consumption);
    return consumption;
  }

  async getMaterialRemainingQuantity(materialId: number): Promise<number> {
    const material = this.materials.get(materialId);
    if (!material) return 0;
    
    return material.quantity;
  }

  async getConsumptionByMaterial(materialId: number): Promise<MaterialConsumption[]> {
    return Array.from(this.materialConsumption.values()).filter(
      (consumption) => consumption.materialId === materialId
    );
  }

  async getStockMovements(_materialId?: number): Promise<StockMovement[]> {
    return [];
  }

  async createStockMovement(_movement: InsertStockMovement): Promise<StockMovement> {
    throw new Error("Not implemented in MemStorage");
  }

  async getDailyStockSummary(_materialId: number, _days?: number): Promise<DailyStockSummary[]> {
    return [];
  }

  async getAggregatedDailyMovements(_days?: number): Promise<{ date: string; totalInbound: number; totalOutbound: number }[]> {
    return [];
  }

  async getProductMovementStats(_days?: number): Promise<{
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    totalInbound: number;
    totalOutbound: number;
    netChange: number;
    priority: 'high' | 'normal';
    lastMovementAt: Date | null;
    sizes: {
      size: string;
      sku: string;
      inbound: number;
      outbound: number;
      netChange: number;
    }[];
  }[]> {
    return [];
  }

  async getProductRestockData(): Promise<{
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    sizes: {
      size: string;
      sku: string;
      currentStock: number;
      restockQty: number;
    }[];
    totalCurrentStock: number;
    totalRestockQty: number;
    priority: 'critical' | 'low' | 'normal';
  }[]> {
    return [];
  }

  async getChannelOrderStats(_days?: number): Promise<{
    channel: string;
    totalOrders: number;
    totalRevenue: number;
    avgDailyOrders: number;
    trend: number;
    forecastedDemand: number;
  }[]> {
    return [];
  }

  async getDailyChannelOrders(_days?: number): Promise<{
    date: string;
    channels: { channel: string; orders: number; revenue: number }[];
    totalOrders: number;
  }[]> {
    return [];
  }

  async getChannelProductSales(_range: 'd' | 'w' | 'm'): Promise<{
    channel: string;
    totalQuantity: number;
    totalRevenue: number;
    forecast: number;
    products: {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      sku: string;
      size: string;
      quantity: number;
      revenue: number;
      forecast: number;
    }[];
  }[]> {
    return [];
  }

  async createMaterialConsumption(consumption: InsertMaterialConsumption): Promise<MaterialConsumption> {
    return this.consumeMaterial(consumption);
  }
}

// Database storage implementation
export class DatabaseStorage implements IStorage {
  // Material methods
  async getMaterials(options?: { limit?: number; offset?: number }): Promise<MaterialWithSkus[]> {
    // Fetch all materials and their SKUs in a single query using a LEFT JOIN
    let query = db
      .select({
        material: materials,
        sku: materialSkus
      })
      .from(materials)
      .leftJoin(materialSkus, eq(materials.id, materialSkus.materialId))
      .orderBy(desc(materials.id), desc(materialSkus.createdAt));
    
    // Apply pagination if provided
    if (options?.limit) {
      query = query.limit(options.limit);
    }
    if (options?.offset) {
      query = query.offset(options.offset);
    }
    
    const result = await query;
    
    // Group the results by material
    const materialsMap = new Map<number, MaterialWithSkus>();
    
    for (const row of result) {
      if (!row.material) continue;
      
      const materialId = row.material.id;
      
      if (!materialsMap.has(materialId)) {
        materialsMap.set(materialId, {
          ...row.material,
          skus: []
        });
      }
      
      if (row.sku) {
        const materialWithSkus = materialsMap.get(materialId)!;
        // Avoid duplicate SKUs
        if (!materialWithSkus.skus.some(s => s.id === row.sku!.id)) {
          materialWithSkus.skus.push(row.sku);
        }
      }
    }
    
    return Array.from(materialsMap.values());
  }

  async getMaterial(id: number): Promise<MaterialWithSkus | undefined> {
    const [material] = await db.select().from(materials).where(eq(materials.id, id));
    if (!material) return undefined;
    
    const skus = await db.select().from(materialSkus)
      .where(eq(materialSkus.materialId, id))
      .orderBy(desc(materialSkus.createdAt));
    return { ...material, skus };
  }

  // Get material by any SKU
  async getMaterialByAnySku(sku: string): Promise<{ material: Material; sku: MaterialSku } | undefined> {
    const [skuResult] = await db.select().from(materialSkus).where(eq(materialSkus.sku, sku));
    if (!skuResult) return undefined;
    
    const [materialResult] = await db.select().from(materials).where(eq(materials.id, skuResult.materialId));
    if (!materialResult) return undefined;
    
    return { material: materialResult, sku: skuResult };
  }

  async createMaterial(insertMaterial: InsertMaterial): Promise<Material> {
    const [material] = await db
      .insert(materials)
      .values({
        ...insertMaterial,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    return material;
  }

  async updateMaterial(id: number, updates: UpdateMaterial): Promise<Material | undefined> {
    const [material] = await db
      .update(materials)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(materials.id, id))
      .returning();
    return material || undefined;
  }

  async deleteMaterial(id: number): Promise<boolean> {
    try {
      // First check if material exists
      const [existing] = await db.select({ id: materials.id })
        .from(materials)
        .where(eq(materials.id, id));
      
      if (!existing) {
        console.log(`Material with id ${id} not found`);
        return false;
      }
      
      // Delete associated data first (to avoid foreign key constraints)
      await db.delete(materialConsumption).where(eq(materialConsumption.materialId, id));
      await db.delete(materialSkus).where(eq(materialSkus.materialId, id));
      
      // Then delete the material
      await db.delete(materials).where(eq(materials.id, id));
      
      console.log(`Successfully deleted material with id ${id}`);
      return true;
    } catch (error) {
      console.error(`Error deleting material with id ${id}:`, error);
      return false;
    }
  }

  async searchMaterials(query: string): Promise<MaterialWithSkus[]> {
    const lowercaseQuery = `%${query.toLowerCase()}%`;
    
    // Use a single query with LEFT JOIN to fetch materials and their SKUs
    const result = await db
      .select({
        material: materials,
        sku: materialSkus
      })
      .from(materials)
      .leftJoin(materialSkus, eq(materials.id, materialSkus.materialId))
      .where(
        sql`LOWER(${materials.name}) LIKE ${lowercaseQuery} OR 
            LOWER(${materials.description}) LIKE ${lowercaseQuery} OR 
            LOWER(${materials.category}) LIKE ${lowercaseQuery}`
      )
      .orderBy(desc(materials.id), desc(materialSkus.createdAt));
    
    // Group the results by material
    const materialsMap = new Map<number, MaterialWithSkus>();
    
    for (const row of result) {
      if (!row.material) continue;
      
      const materialId = row.material.id;
      
      if (!materialsMap.has(materialId)) {
        materialsMap.set(materialId, {
          ...row.material,
          skus: []
        });
      }
      
      if (row.sku) {
        const materialWithSkus = materialsMap.get(materialId)!;
        if (!materialWithSkus.skus.some(s => s.id === row.sku!.id)) {
          materialWithSkus.skus.push(row.sku);
        }
      }
    }
    
    return Array.from(materialsMap.values());
  }

  async getMaterialsByCategory(category: string): Promise<MaterialWithSkus[]> {
    // Use a single query with LEFT JOIN to fetch materials and their SKUs
    const result = await db
      .select({
        material: materials,
        sku: materialSkus
      })
      .from(materials)
      .leftJoin(materialSkus, eq(materials.id, materialSkus.materialId))
      .where(eq(materials.category, category))
      .orderBy(desc(materials.id), desc(materialSkus.createdAt));
    
    // Group the results by material
    const materialsMap = new Map<number, MaterialWithSkus>();
    
    for (const row of result) {
      if (!row.material) continue;
      
      const materialId = row.material.id;
      
      if (!materialsMap.has(materialId)) {
        materialsMap.set(materialId, {
          ...row.material,
          skus: []
        });
      }
      
      if (row.sku) {
        const materialWithSkus = materialsMap.get(materialId)!;
        if (!materialWithSkus.skus.some(s => s.id === row.sku!.id)) {
          materialWithSkus.skus.push(row.sku);
        }
      }
    }
    
    return Array.from(materialsMap.values());
  }

  async getLowStockMaterials(): Promise<MaterialWithSkus[]> {
    // Use a single query with LEFT JOIN to fetch materials and their SKUs
    const result = await db
      .select({
        material: materials,
        sku: materialSkus
      })
      .from(materials)
      .leftJoin(materialSkus, eq(materials.id, materialSkus.materialId))
      .where(sql`${materials.quantity} <= ${materials.minStockLevel}`)
      .orderBy(desc(materials.id), desc(materialSkus.createdAt));
    
    // Group the results by material
    const materialsMap = new Map<number, MaterialWithSkus>();
    
    for (const row of result) {
      if (!row.material) continue;
      
      const materialId = row.material.id;
      
      if (!materialsMap.has(materialId)) {
        materialsMap.set(materialId, {
          ...row.material,
          skus: []
        });
      }
      
      if (row.sku) {
        const materialWithSkus = materialsMap.get(materialId)!;
        if (!materialWithSkus.skus.some(s => s.id === row.sku!.id)) {
          materialWithSkus.skus.push(row.sku);
        }
      }
    }
    
    return Array.from(materialsMap.values());
  }

  async getStockStats(): Promise<{ totalItems: number; lowStock: number; categories: number }> {
    const [totalItems] = await db.select({ count: sql<number>`count(*)` }).from(materials);
    
    const [lowStockCount] = await db.select({ count: sql<number>`count(*)` })
      .from(materials)
      .where(sql`${materials.quantity} <= ${materials.minStockLevel}`);
    
    const categoriesResult = await db.select({ category: materials.category })
      .from(materials)
      .groupBy(materials.category);
    
    return {
      totalItems: totalItems.count,
      lowStock: lowStockCount.count,
      categories: categoriesResult.length,
    };
  }

  // Product methods
  async getProducts(): Promise<Product[]> {
    return await db.select().from(products).orderBy(desc(products.id));
  }

  async getProduct(id: number): Promise<Product | undefined> {
    const [product] = await db.select().from(products).where(eq(products.id, id));
    return product || undefined;
  }

  async createProduct(insertProduct: InsertProduct): Promise<Product> {
    const [product] = await db
      .insert(products)
      .values({
        ...insertProduct,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    return product;
  }

  // Product SKU methods
  async getProductSkus(): Promise<ProductSku[]> {
    return await db.select().from(productSkus).orderBy(desc(productSkus.id));
  }

  async getProductSkusByProduct(productId: number): Promise<ProductSku[]> {
    return await db.select().from(productSkus).where(eq(productSkus.productId, productId));
  }

  async createProductSku(insertProductSku: InsertProductSku): Promise<ProductSku> {
    const [productSku] = await db
      .insert(productSkus)
      .values({
        ...insertProductSku,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    return productSku;
  }

  // Material consumption methods
  async getMaterialConsumption(): Promise<MaterialConsumption[]> {
    return await db.select().from(materialConsumption).orderBy(desc(materialConsumption.id));
  }

  async consumeMaterial(insertConsumption: InsertMaterialConsumption): Promise<MaterialConsumption> {
    // Start a transaction to update material quantity and insert consumption record
    return await db.transaction(async (tx) => {
      // Insert consumption record
      const [consumption] = await tx
        .insert(materialConsumption)
        .values({
          ...insertConsumption,
          consumedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      // Update material quantity
      const totalUsed = insertConsumption.quantityUsed * (insertConsumption.quantityProduced || 1);
      await tx
        .update(materials)
        .set({
          quantity: sql`GREATEST(0, ${materials.quantity} - ${totalUsed})`,
          updatedAt: new Date(),
        })
        .where(eq(materials.id, insertConsumption.materialId));

      return consumption;
    });
  }

  async getMaterialRemainingQuantity(materialId: number): Promise<number> {
    const [material] = await db.select({ quantity: materials.quantity })
      .from(materials)
      .where(eq(materials.id, materialId));
    return material?.quantity || 0;
  }

  async getConsumptionByMaterial(materialId: number): Promise<MaterialConsumption[]> {
    return await db.select().from(materialConsumption)
      .where(eq(materialConsumption.materialId, materialId))
      .orderBy(desc(materialConsumption.consumedAt));
  }

  // Activity log methods
  async getActivityLogs(): Promise<ActivityLog[]> {
    return await db.select().from(activityLogs)
      .orderBy(desc(activityLogs.timestamp))
      .limit(500);
  }

  async createActivityLog(log: InsertActivityLog): Promise<ActivityLog> {
    const [newLog] = await db.insert(activityLogs)
      .values(log)
      .returning();
    return newLog;
  }



  // Material SKU methods
  async getMaterialSkus(materialId: number): Promise<MaterialSku[]> {
    return await db.select().from(materialSkus)
      .where(eq(materialSkus.materialId, materialId))
      .orderBy(desc(materialSkus.createdAt));
  }

  async getMaterialSku(id: number): Promise<MaterialSku | undefined> {
    const [sku] = await db.select().from(materialSkus).where(eq(materialSkus.id, id));
    return sku || undefined;
  }

  async createMaterialSku(insertMaterialSku: InsertMaterialSku): Promise<MaterialSku> {
    const [sku] = await db
      .insert(materialSkus)
      .values({
        ...insertMaterialSku,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    return sku;
  }

  async updateMaterialSku(id: number, updates: UpdateMaterialSku): Promise<MaterialSku | undefined> {
    const [sku] = await db
      .update(materialSkus)
      .set({
        ...updates,
        updatedAt: new Date(),
      })
      .where(eq(materialSkus.id, id))
      .returning();
    return sku || undefined;
  }

  async deleteMaterialSku(id: number): Promise<boolean> {
    const result = await db.delete(materialSkus).where(eq(materialSkus.id, id));
    return result.rowCount !== undefined && result.rowCount > 0;
  }

  // Stock movement methods
  async getStockMovements(materialId?: number): Promise<StockMovement[]> {
    if (materialId) {
      return await db.select().from(stockMovements)
        .where(eq(stockMovements.materialId, materialId))
        .orderBy(desc(stockMovements.movementDate));
    }
    return await db.select().from(stockMovements)
      .orderBy(desc(stockMovements.movementDate))
      .limit(500);
  }

  async createStockMovement(movement: InsertStockMovement): Promise<StockMovement> {
    const [newMovement] = await db.insert(stockMovements)
      .values(movement)
      .returning();
    return newMovement;
  }

  async getDailyStockSummary(materialId: number, days: number = 30): Promise<DailyStockSummary[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    
    return await db.select().from(dailyStockSummary)
      .where(eq(dailyStockSummary.materialId, materialId))
      .orderBy(desc(dailyStockSummary.date))
      .limit(days);
  }

  async getAggregatedDailyMovements(days: number = 30): Promise<{ date: string; totalInbound: number; totalOutbound: number }[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const result = await db.select({
      date: sql<string>`DATE(${stockMovements.movementDate})`,
      totalInbound: sql<number>`COALESCE(SUM(CASE WHEN ${stockMovements.movementType} = 'inbound' THEN ${stockMovements.quantity} ELSE 0 END), 0)`,
      totalOutbound: sql<number>`COALESCE(SUM(CASE WHEN ${stockMovements.movementType} = 'outbound' THEN ${stockMovements.quantity} ELSE 0 END), 0)`,
    })
    .from(stockMovements)
    .groupBy(sql`DATE(${stockMovements.movementDate})`)
    .orderBy(sql`DATE(${stockMovements.movementDate})`);

    return result.map(r => ({
      date: String(r.date),
      totalInbound: Number(r.totalInbound),
      totalOutbound: Number(r.totalOutbound),
    }));
  }

  async getProductMovementStats(days: number = 30): Promise<{
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    totalInbound: number;
    totalOutbound: number;
    netChange: number;
    priority: 'high' | 'normal';
    lastMovementAt: Date | null;
    sizes: {
      size: string;
      sku: string;
      inbound: number;
      outbound: number;
      netChange: number;
    }[];
  }[]> {
    const result = await db.select({
      productId: products.id,
      productName: products.name,
      thumbnailUrl: products.thumbnailUrl,
      size: productSkus.size,
      sku: productSkus.sku,
      inbound: sql<number>`COALESCE(SUM(CASE WHEN ${stockMovements.movementType} = 'inbound' THEN ${stockMovements.quantity} ELSE 0 END), 0)`,
      outbound: sql<number>`COALESCE(SUM(CASE WHEN ${stockMovements.movementType} = 'outbound' THEN ${stockMovements.quantity} ELSE 0 END), 0)`,
      lastMovementAt: sql<Date>`MAX(${stockMovements.movementDate})`,
    })
    .from(productSkus)
    .innerJoin(products, eq(productSkus.productId, products.id))
    .leftJoin(stockMovements, eq(stockMovements.productSkuId, productSkus.id))
    .groupBy(products.id, products.name, products.thumbnailUrl, productSkus.size, productSkus.sku)
    .orderBy(products.name, sql`CASE 
      WHEN ${productSkus.size} = 'S' THEN 1 
      WHEN ${productSkus.size} = 'M' THEN 2 
      WHEN ${productSkus.size} = 'L' THEN 3 
      WHEN ${productSkus.size} = 'XL' THEN 4 
      WHEN ${productSkus.size} = 'XXL' THEN 5 
      ELSE 6 END`);

    const productMap = new Map<number, {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      totalInbound: number;
      totalOutbound: number;
      lastMovementAt: Date | null;
      sizes: { size: string; sku: string; inbound: number; outbound: number; netChange: number }[];
    }>();

    for (const row of result) {
      const inbound = Number(row.inbound);
      const outbound = Number(row.outbound);

      if (!productMap.has(row.productId)) {
        productMap.set(row.productId, {
          productId: row.productId,
          productName: row.productName,
          thumbnailUrl: row.thumbnailUrl,
          totalInbound: 0,
          totalOutbound: 0,
          lastMovementAt: null,
          sizes: [],
        });
      }

      const product = productMap.get(row.productId)!;
      product.totalInbound += inbound;
      product.totalOutbound += outbound;
      if (row.lastMovementAt && (!product.lastMovementAt || row.lastMovementAt > product.lastMovementAt)) {
        product.lastMovementAt = row.lastMovementAt;
      }
      product.sizes.push({
        size: row.size,
        sku: row.sku,
        inbound,
        outbound,
        netChange: inbound - outbound,
      });
    }

    return Array.from(productMap.values()).map(p => ({
      ...p,
      netChange: p.totalInbound - p.totalOutbound,
      priority: p.totalOutbound > p.totalInbound ? 'high' as const : 'normal' as const,
    })).sort((a, b) => b.totalOutbound - a.totalOutbound);
  }

  async getProductRestockData(): Promise<{
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    sizes: {
      size: string;
      sku: string;
      currentStock: number;
      restockQty: number;
    }[];
    totalCurrentStock: number;
    totalRestockQty: number;
    priority: 'critical' | 'low' | 'normal';
  }[]> {
    const result = await db.select({
      productId: products.id,
      productName: products.name,
      thumbnailUrl: products.thumbnailUrl,
      size: productSkus.size,
      sku: productSkus.sku,
      totalInbound: sql<number>`COALESCE(SUM(CASE WHEN ${stockMovements.movementType} = 'inbound' THEN ${stockMovements.quantity} ELSE 0 END), 0)`,
      totalOutbound: sql<number>`COALESCE(SUM(CASE WHEN ${stockMovements.movementType} = 'outbound' THEN ${stockMovements.quantity} ELSE 0 END), 0)`,
    })
    .from(productSkus)
    .innerJoin(products, eq(productSkus.productId, products.id))
    .leftJoin(stockMovements, eq(stockMovements.productSkuId, productSkus.id))
    .groupBy(products.id, products.name, products.thumbnailUrl, productSkus.size, productSkus.sku)
    .orderBy(products.name, sql`CASE 
      WHEN ${productSkus.size} = 'S' THEN 1 
      WHEN ${productSkus.size} = 'M' THEN 2 
      WHEN ${productSkus.size} = 'L' THEN 3 
      WHEN ${productSkus.size} = 'XL' THEN 4 
      WHEN ${productSkus.size} = 'XXL' THEN 5 
      ELSE 6 END`);

    const productMap = new Map<number, {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      sizes: { size: string; sku: string; currentStock: number; restockQty: number }[];
    }>();

    for (const row of result) {
      const inbound = Number(row.totalInbound);
      const outbound = Number(row.totalOutbound);
      const currentStock = Math.max(0, inbound - outbound);
      const restockQty = currentStock < 50 ? Math.max(0, 100 - currentStock) : 0;

      if (!productMap.has(row.productId)) {
        productMap.set(row.productId, {
          productId: row.productId,
          productName: row.productName,
          thumbnailUrl: row.thumbnailUrl,
          sizes: [],
        });
      }

      const product = productMap.get(row.productId)!;
      product.sizes.push({
        size: row.size,
        sku: row.sku,
        currentStock,
        restockQty,
      });
    }

    return Array.from(productMap.values()).map(p => {
      const totalCurrentStock = p.sizes.reduce((sum, s) => sum + s.currentStock, 0);
      const totalRestockQty = p.sizes.reduce((sum, s) => sum + s.restockQty, 0);
      
      let priority: 'critical' | 'low' | 'normal' = 'normal';
      if (totalCurrentStock < 100) priority = 'critical';
      else if (totalCurrentStock < 300) priority = 'low';

      return {
        ...p,
        totalCurrentStock,
        totalRestockQty,
        priority,
      };
    }).sort((a, b) => {
      const priorityOrder = { critical: 0, low: 1, normal: 2 };
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    });
  }

  async getChannelOrderStats(days: number = 30): Promise<{
    channel: string;
    totalOrders: number;
    totalRevenue: number;
    avgDailyOrders: number;
    trend: number;
    forecastedDemand: number;
  }[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const result = await db.select({
      channel: channelOrders.channel,
      totalOrders: sql<number>`COALESCE(SUM(${channelOrders.orderCount}), 0)`,
      totalRevenue: sql<number>`COALESCE(SUM(${channelOrders.totalRevenue}), 0)`,
    })
    .from(channelOrders)
    .where(sql`${channelOrders.orderDate} >= ${startDate}`)
    .groupBy(channelOrders.channel)
    .orderBy(sql`COALESCE(SUM(${channelOrders.orderCount}), 0) DESC`);

    const halfDays = Math.floor(days / 2);
    const midDate = new Date();
    midDate.setDate(midDate.getDate() - halfDays);

    const firstHalf = await db.select({
      channel: channelOrders.channel,
      orders: sql<number>`COALESCE(SUM(${channelOrders.orderCount}), 0)`,
    })
    .from(channelOrders)
    .where(sql`${channelOrders.orderDate} >= ${startDate} AND ${channelOrders.orderDate} < ${midDate}`)
    .groupBy(channelOrders.channel);

    const secondHalf = await db.select({
      channel: channelOrders.channel,
      orders: sql<number>`COALESCE(SUM(${channelOrders.orderCount}), 0)`,
    })
    .from(channelOrders)
    .where(sql`${channelOrders.orderDate} >= ${midDate}`)
    .groupBy(channelOrders.channel);

    const firstHalfMap = new Map(firstHalf.map(r => [r.channel, Number(r.orders)]));
    const secondHalfMap = new Map(secondHalf.map(r => [r.channel, Number(r.orders)]));

    return result.map(r => {
      const totalOrders = Number(r.totalOrders);
      const avgDailyOrders = Math.round(totalOrders / days);
      const first = firstHalfMap.get(r.channel) || 0;
      const second = secondHalfMap.get(r.channel) || 0;
      const trend = first > 0 ? ((second - first) / first) * 100 : 0;
      const forecastedDemand = Math.round(avgDailyOrders * 7 * (1 + trend / 100));

      return {
        channel: r.channel,
        totalOrders,
        totalRevenue: Number(r.totalRevenue),
        avgDailyOrders,
        trend: Math.round(trend * 10) / 10,
        forecastedDemand: Math.max(0, forecastedDemand),
      };
    });
  }

  async getDailyChannelOrders(days: number = 30): Promise<{
    date: string;
    channels: { channel: string; orders: number; revenue: number }[];
    totalOrders: number;
  }[]> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const result = await db.select({
      date: sql<string>`DATE(${channelOrders.orderDate})`,
      channel: channelOrders.channel,
      orders: sql<number>`COALESCE(SUM(${channelOrders.orderCount}), 0)`,
      revenue: sql<number>`COALESCE(SUM(${channelOrders.totalRevenue}), 0)`,
    })
    .from(channelOrders)
    .where(sql`${channelOrders.orderDate} >= ${startDate}`)
    .groupBy(sql`DATE(${channelOrders.orderDate})`, channelOrders.channel)
    .orderBy(sql`DATE(${channelOrders.orderDate})`);

    const dateMap = new Map<string, { channels: { channel: string; orders: number; revenue: number }[]; totalOrders: number }>();

    for (const row of result) {
      const dateStr = String(row.date);
      if (!dateMap.has(dateStr)) {
        dateMap.set(dateStr, { channels: [], totalOrders: 0 });
      }
      const entry = dateMap.get(dateStr)!;
      const orders = Number(row.orders);
      entry.channels.push({
        channel: row.channel,
        orders,
        revenue: Number(row.revenue),
      });
      entry.totalOrders += orders;
    }

    return Array.from(dateMap.entries()).map(([date, data]) => ({
      date,
      ...data,
    }));
  }

  async getChannelProductSales(range: 'd' | 'w' | 'm'): Promise<{
    channel: string;
    totalQuantity: number;
    totalRevenue: number;
    forecast: number;
    products: {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      quantity: number;
      revenue: number;
      forecast: number;
    }[];
  }[]> {
    const days = range === 'd' ? 1 : range === 'w' ? 7 : 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    
    const historicalStartDate = new Date();
    historicalStartDate.setDate(historicalStartDate.getDate() - (days * 2));
    const historicalEndDate = new Date();
    historicalEndDate.setDate(historicalEndDate.getDate() - days);

    const result = await db.select({
      channel: channelProductSales.channel,
      productId: products.id,
      productName: products.name,
      thumbnailUrl: products.thumbnailUrl,
      quantity: sql<number>`COALESCE(SUM(${channelProductSales.quantity}), 0)`,
      revenue: sql<number>`COALESCE(SUM(${channelProductSales.revenue}), 0)`,
    })
    .from(channelProductSales)
    .innerJoin(productSkus, eq(channelProductSales.productSkuId, productSkus.id))
    .innerJoin(products, eq(productSkus.productId, products.id))
    .where(sql`${channelProductSales.saleDate} >= ${startDate}`)
    .groupBy(
      channelProductSales.channel,
      products.id,
      products.name,
      products.thumbnailUrl
    )
    .orderBy(channelProductSales.channel, sql`COALESCE(SUM(${channelProductSales.quantity}), 0) DESC`);

    const historicalResult = await db.select({
      channel: channelProductSales.channel,
      productId: products.id,
      quantity: sql<number>`COALESCE(SUM(${channelProductSales.quantity}), 0)`,
    })
    .from(channelProductSales)
    .innerJoin(productSkus, eq(channelProductSales.productSkuId, productSkus.id))
    .innerJoin(products, eq(productSkus.productId, products.id))
    .where(sql`${channelProductSales.saleDate} >= ${historicalStartDate} AND ${channelProductSales.saleDate} < ${historicalEndDate}`)
    .groupBy(channelProductSales.channel, products.id);

    const historicalMap = new Map<string, number>();
    for (const row of historicalResult) {
      const key = `${row.channel}-${row.productId}`;
      historicalMap.set(key, Number(row.quantity));
    }

    const channelMap = new Map<string, {
      channel: string;
      totalQuantity: number;
      totalRevenue: number;
      forecast: number;
      products: {
        productId: number;
        productName: string;
        thumbnailUrl: string | null;
        quantity: number;
        revenue: number;
        forecast: number;
      }[];
    }>();

    for (const row of result) {
      if (!channelMap.has(row.channel)) {
        channelMap.set(row.channel, {
          channel: row.channel,
          totalQuantity: 0,
          totalRevenue: 0,
          forecast: 0,
          products: [],
        });
      }

      const channelData = channelMap.get(row.channel)!;
      const quantity = Number(row.quantity);
      const revenue = Number(row.revenue);

      const historicalKey = `${row.channel}-${row.productId}`;
      const historicalQty = historicalMap.get(historicalKey) || 0;
      
      const avgQty = (quantity + historicalQty) / 2;
      const trend = historicalQty > 0 ? (quantity - historicalQty) / historicalQty : 0;
      const trendMultiplier = 1 + (trend * 0.3);
      const forecast = Math.round(avgQty * Math.max(0.5, Math.min(1.5, trendMultiplier)));

      channelData.totalQuantity += quantity;
      channelData.totalRevenue += revenue;
      channelData.forecast += forecast;

      if (channelData.products.length < 10) {
        channelData.products.push({
          productId: row.productId,
          productName: row.productName,
          thumbnailUrl: row.thumbnailUrl,
          quantity,
          revenue,
          forecast,
        });
      }
    }

    return Array.from(channelMap.values()).sort((a, b) => b.totalQuantity - a.totalQuantity);
  }

  async getTopProductSales(range: 'd' | 'w' | 'm'): Promise<{
    products: {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      quantity: number;
      revenue: number;
      forecast: number;
    }[];
    summary: {
      totalQuantity: number;
      totalRevenue: number;
      totalForecast: number;
    };
  }> {
    const days = range === 'd' ? 1 : range === 'w' ? 7 : 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    
    const historicalStartDate = new Date();
    historicalStartDate.setDate(historicalStartDate.getDate() - (days * 2));
    const historicalEndDate = new Date();
    historicalEndDate.setDate(historicalEndDate.getDate() - days);

    const result = await db.select({
      productId: products.id,
      productName: products.name,
      thumbnailUrl: products.thumbnailUrl,
      quantity: sql<number>`COALESCE(SUM(${channelProductSales.quantity}), 0)`,
      revenue: sql<number>`COALESCE(SUM(${channelProductSales.revenue}), 0)`,
    })
    .from(channelProductSales)
    .innerJoin(productSkus, eq(channelProductSales.productSkuId, productSkus.id))
    .innerJoin(products, eq(productSkus.productId, products.id))
    .where(sql`${channelProductSales.saleDate} >= ${startDate}`)
    .groupBy(products.id, products.name, products.thumbnailUrl)
    .orderBy(sql`COALESCE(SUM(${channelProductSales.quantity}), 0) DESC`)
    .limit(10);

    const historicalResult = await db.select({
      productId: products.id,
      quantity: sql<number>`COALESCE(SUM(${channelProductSales.quantity}), 0)`,
    })
    .from(channelProductSales)
    .innerJoin(productSkus, eq(channelProductSales.productSkuId, productSkus.id))
    .innerJoin(products, eq(productSkus.productId, products.id))
    .where(sql`${channelProductSales.saleDate} >= ${historicalStartDate} AND ${channelProductSales.saleDate} < ${historicalEndDate}`)
    .groupBy(products.id);

    const historicalMap = new Map<number, number>();
    for (const row of historicalResult) {
      historicalMap.set(row.productId, Number(row.quantity));
    }

    let totalQuantity = 0;
    let totalRevenue = 0;
    let totalForecast = 0;

    const productsWithForecast = result.map(row => {
      const quantity = Number(row.quantity);
      const revenue = Number(row.revenue);
      const historicalQty = historicalMap.get(row.productId) || 0;
      
      const avgQty = (quantity + historicalQty) / 2;
      const trend = historicalQty > 0 ? (quantity - historicalQty) / historicalQty : 0;
      const trendMultiplier = 1 + (trend * 0.3);
      const forecast = Math.round(avgQty * Math.max(0.5, Math.min(1.5, trendMultiplier)));

      totalQuantity += quantity;
      totalRevenue += revenue;
      totalForecast += forecast;

      return {
        productId: row.productId,
        productName: row.productName,
        thumbnailUrl: row.thumbnailUrl,
        quantity,
        revenue,
        forecast,
      };
    });

    return {
      products: productsWithForecast,
      summary: { totalQuantity, totalRevenue, totalForecast },
    };
  }

  // Dashboard methods implementation
  async getOrders(startDate?: Date, endDate?: Date): Promise<{
    orders: (Order & { 
      items: { 
        productSkuId: number;
        productName: string;
        size: string;
        quantity: number;
        unitPrice: number;
      }[];
    })[];
    summary: {
      totalOrders: number;
      pendingOrders: number;
      completedOrders: number;
      totalRevenue: number;
    };
  }> {
    let ordersResult: Order[];
    
    if (startDate && endDate) {
      ordersResult = await db.select().from(orders)
        .where(sql`${orders.orderDate} >= ${startDate} AND ${orders.orderDate} <= ${endDate}`)
        .orderBy(desc(orders.orderDate));
    } else if (startDate) {
      ordersResult = await db.select().from(orders)
        .where(sql`${orders.orderDate} >= ${startDate}`)
        .orderBy(desc(orders.orderDate));
    } else if (endDate) {
      ordersResult = await db.select().from(orders)
        .where(sql`${orders.orderDate} <= ${endDate}`)
        .orderBy(desc(orders.orderDate));
    } else {
      ordersResult = await db.select().from(orders).orderBy(desc(orders.orderDate));
    }

    const ordersWithItems = await Promise.all(
      ordersResult.map(async (order) => {
        const items = await db.select({
          productSkuId: orderItems.productSkuId,
          productName: products.name,
          size: productSkus.size,
          quantity: orderItems.quantity,
          unitPrice: orderItems.unitPrice,
        })
        .from(orderItems)
        .innerJoin(productSkus, eq(orderItems.productSkuId, productSkus.id))
        .innerJoin(products, eq(productSkus.productId, products.id))
        .where(eq(orderItems.orderId, order.id));

        return { ...order, items };
      })
    );

    const totalOrders = ordersResult.length;
    const pendingOrders = ordersResult.filter(o => o.status === 'pending' || o.status === 'processing').length;
    const completedOrders = ordersResult.filter(o => o.status === 'completed').length;
    const totalRevenue = ordersResult.reduce((sum, o) => sum + o.totalAmount, 0);

    return {
      orders: ordersWithItems,
      summary: { totalOrders, pendingOrders, completedOrders, totalRevenue },
    };
  }

  async getWipInventory(): Promise<{
    items: {
      id: number;
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      size: string;
      sku: string;
      quantity: number;
      batchNumber: string | null;
      productionType: string;
      vendorName: string | null;
      startedAt: Date | null;
      expectedCompletionAt: Date | null;
    }[];
    summary: {
      totalItems: number;
      totalQuantity: number;
    };
  }> {
    const result = await db.select({
      id: wipInventory.id,
      productId: products.id,
      productName: products.name,
      thumbnailUrl: products.thumbnailUrl,
      size: productSkus.size,
      sku: productSkus.sku,
      quantity: wipInventory.quantity,
      batchNumber: wipInventory.batchNumber,
      productionType: wipInventory.productionType,
      vendorName: wipInventory.vendorName,
      startedAt: wipInventory.startedAt,
      expectedCompletionAt: wipInventory.expectedCompletionAt,
    })
    .from(wipInventory)
    .innerJoin(productSkus, eq(wipInventory.productSkuId, productSkus.id))
    .innerJoin(products, eq(productSkus.productId, products.id))
    .orderBy(desc(wipInventory.startedAt));

    const totalItems = result.length;
    const totalQuantity = result.reduce((sum, item) => sum + item.quantity, 0);

    return {
      items: result,
      summary: { totalItems, totalQuantity },
    };
  }

  async getShelfInventory(): Promise<{
    items: {
      id: number;
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      size: string;
      sku: string;
      quantity: number;
      location: string | null;
      lastRestockedAt: Date | null;
    }[];
    summary: {
      totalItems: number;
      totalQuantity: number;
    };
  }> {
    const result = await db.select({
      id: shelfInventory.id,
      productId: products.id,
      productName: products.name,
      thumbnailUrl: products.thumbnailUrl,
      size: productSkus.size,
      sku: productSkus.sku,
      quantity: shelfInventory.quantity,
      location: shelfInventory.location,
      lastRestockedAt: shelfInventory.lastRestockedAt,
    })
    .from(shelfInventory)
    .innerJoin(productSkus, eq(shelfInventory.productSkuId, productSkus.id))
    .innerJoin(products, eq(productSkus.productId, products.id))
    .orderBy(products.name, productSkus.size);

    const totalItems = result.length;
    const totalQuantity = result.reduce((sum, item) => sum + item.quantity, 0);

    return {
      items: result,
      summary: { totalItems, totalQuantity },
    };
  }

  async lookupProductLocation(productSkuId: number): Promise<{
    productId: number;
    productName: string;
    size: string;
    sku: string;
    wipQuantity: number;
    shelfQuantity: number;
    pendingOrderQuantity: number;
  } | null> {
    const skuInfo = await db.select({
      productId: products.id,
      productName: products.name,
      size: productSkus.size,
      sku: productSkus.sku,
    })
    .from(productSkus)
    .innerJoin(products, eq(productSkus.productId, products.id))
    .where(eq(productSkus.id, productSkuId))
    .limit(1);

    if (skuInfo.length === 0) return null;

    const wipResult = await db.select({
      quantity: sql<number>`COALESCE(SUM(${wipInventory.quantity}), 0)`,
    })
    .from(wipInventory)
    .where(eq(wipInventory.productSkuId, productSkuId));

    const shelfResult = await db.select({
      quantity: sql<number>`COALESCE(SUM(${shelfInventory.quantity}), 0)`,
    })
    .from(shelfInventory)
    .where(eq(shelfInventory.productSkuId, productSkuId));

    const pendingOrderResult = await db.select({
      quantity: sql<number>`COALESCE(SUM(${orderItems.quantity}), 0)`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(sql`${orderItems.productSkuId} = ${productSkuId} AND ${orders.status} IN ('pending', 'processing')`);

    return {
      ...skuInfo[0],
      wipQuantity: Number(wipResult[0]?.quantity || 0),
      shelfQuantity: Number(shelfResult[0]?.quantity || 0),
      pendingOrderQuantity: Number(pendingOrderResult[0]?.quantity || 0),
    };
  }

  async createOrder(order: InsertOrder): Promise<Order> {
    const [newOrder] = await db.insert(orders).values(order).returning();
    return newOrder;
  }

  async createOrderItem(item: InsertOrderItem): Promise<OrderItem> {
    const [newItem] = await db.insert(orderItems).values(item).returning();
    return newItem;
  }

  async createWipInventory(item: InsertWipInventory): Promise<WipInventory> {
    const [newItem] = await db.insert(wipInventory).values(item).returning();
    return newItem;
  }

  async updateWipInventory(id: number, updates: Partial<InsertWipInventory>): Promise<WipInventory | undefined> {
    const [updated] = await db.update(wipInventory)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(wipInventory.id, id))
      .returning();
    return updated;
  }

  async createShelfInventory(item: InsertShelfInventory): Promise<ShelfInventory> {
    const [newItem] = await db.insert(shelfInventory).values(item).returning();
    return newItem;
  }

  async updateShelfInventory(id: number, updates: Partial<InsertShelfInventory>): Promise<ShelfInventory | undefined> {
    const [updated] = await db.update(shelfInventory)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(shelfInventory.id, id))
      .returning();
    return updated;
  }
}

export const storage = new DatabaseStorage();
