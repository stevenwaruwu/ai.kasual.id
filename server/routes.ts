import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { predictionService } from "./prediction-service";
import { userStorage } from "./userStorage";
import { 
  insertMaterialSchema, 
  updateMaterialSchema,
  insertMaterialSkuSchema,
  updateMaterialSkuSchema,
  insertProductSchema,
  insertProductSkuSchema,
  insertMaterialConsumptionSchema,
  insertStockMovementSchema,
  insertUserSchema,
  updateUserSchema,
  User,
  InsertUser,
  UpdateUser,
  roles
} from "@shared/schema";
import { z } from "zod";

export async function registerRoutes(app: Express): Promise<Server> {
  // Health check endpoints - respond immediately without dependencies
  app.get('/health', (req, res) => {
    res.json({ status: 'healthy', timestamp: new Date().toISOString() });
  });

  app.get('/ping', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Root health check - only respond with JSON for specific health check requests
  app.get('/', (req, res, next) => {
    const acceptHeader = req.get('Accept') || '';
    const userAgent = req.get('User-Agent') || '';
    
    // Only handle as health check for specific requests
    if ((acceptHeader.includes('application/json') && !acceptHeader.includes('text/html')) || 
        userAgent.includes('curl') || 
        userAgent.includes('health') ||
        userAgent.includes('check') ||
        req.query.health === 'true') {
      res.json({ status: 'ok', timestamp: new Date().toISOString() });
    } else {
      // Pass through to serve the React app for browser requests
      next();
    }
  });

  // Get all materials with optional pagination
  app.get("/api/materials", async (req, res) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
      const offset = req.query.offset ? parseInt(req.query.offset as string) : undefined;
      
      const materials = await storage.getMaterials({ limit, offset });
      
      // Set cache headers for better performance
      res.set('Cache-Control', 'private, max-age=30');
      res.json(materials);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch materials" });
    }
  });

  // Get material by ID
  app.get("/api/materials/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const material = await storage.getMaterial(id);
      if (!material) {
        return res.status(404).json({ error: "Material not found" });
      }
      res.json(material);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch material" });
    }
  });

  // Create new material
  app.post("/api/materials", async (req, res) => {
    try {
      // Convert dateOfPurchase to Date object if it's a string
      const dataToValidate = {
        ...req.body,
        dateOfPurchase: req.body.dateOfPurchase ? new Date(req.body.dateOfPurchase) : undefined
      };
      const validatedData = insertMaterialSchema.parse(dataToValidate);
      const material = await storage.createMaterial(validatedData);
      res.status(201).json(material);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to create material" });
    }
  });

  // Update material
  app.patch("/api/materials/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      // Convert dateOfPurchase to Date object if it's a string
      const dataToValidate = {
        ...req.body,
        dateOfPurchase: req.body.dateOfPurchase ? new Date(req.body.dateOfPurchase) : undefined
      };
      const validatedData = updateMaterialSchema.parse(dataToValidate);

      const material = await storage.updateMaterial(id, validatedData);
      if (!material) {
        return res.status(404).json({ error: "Material not found" });
      }
      res.json(material);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to update material" });
    }
  });

  // Bulk update materials (must be defined before :id routes)
  app.patch("/api/materials/bulk", async (req, res) => {
    try {
      const { ids, updates } = req.body;
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: "No material IDs provided" });
      }
      
      // Parse IDs to integers (handle both number and string IDs)
      const numericIds = ids.map(id => {
        if (typeof id === 'number') {
          return id;
        }
        return parseInt(id, 10);
      }).filter(id => !isNaN(id) && id > 0);
      if (numericIds.length === 0) {
        return res.status(400).json({ error: "Invalid material IDs provided" });
      }
      
      const validatedUpdates = updateMaterialSchema.parse(updates);
      const results = await Promise.all(
        numericIds.map(id => storage.updateMaterial(id, validatedUpdates))
      );
      
      res.json({ success: true, updated: results.filter(Boolean).length });
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to update materials" });
    }
  });

  // Bulk delete materials (must be defined before :id routes)
  app.delete("/api/materials/bulk", async (req, res) => {
    try {
      const { ids } = req.body;
      console.log("Bulk delete request received with body:", req.body);
      console.log("IDs array:", JSON.stringify(ids));
      
      if (!ids) {
        return res.status(400).json({ error: "IDs field is missing from request body" });
      }
      
      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: "No material IDs provided or IDs is not an array" });
      }
      
      // Parse IDs to integers and validate
      const numericIds = [];
      const invalidIds = [];
      
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        console.log(`Processing ID at index ${i}: value="${id}", type="${typeof id}"`);
        
        if (id === null || id === undefined || id === '') {
          invalidIds.push({ index: i, value: id, reason: 'empty or null' });
          continue;
        }
        
        // Handle both number and string IDs
        let parsed: number;
        if (typeof id === 'number') {
          parsed = id;
        } else {
          parsed = parseInt(id, 10);
        }
        console.log(`Parsed result: ${parsed}`);
        
        if (!isNaN(parsed) && parsed > 0) {
          numericIds.push(parsed);
        } else {
          invalidIds.push({ index: i, value: id, reason: 'not a valid positive integer' });
        }
      }
      
      console.log("Valid numeric IDs:", numericIds);
      console.log("Invalid IDs:", invalidIds);
      
      if (numericIds.length === 0) {
        return res.status(400).json({ 
          error: "No valid material IDs provided",
          invalidIds: invalidIds
        });
      }
      
      const results = await Promise.all(
        numericIds.map(async (id) => {
          try {
            console.log(`Attempting to delete material with ID: ${id}`);
            const result = await storage.deleteMaterial(id);
            console.log(`Delete result for ID ${id}: ${result}`);
            return { id, success: result };
          } catch (err) {
            console.error(`Failed to delete material ${id}:`, err);
            return { id, success: false, error: err.message };
          }
        })
      );
      
      const successCount = results.filter(r => r.success).length;
      const failedDeletes = results.filter(r => !r.success);
      
      console.log(`Bulk delete completed: ${successCount}/${numericIds.length} successful`);
      
      if (failedDeletes.length > 0) {
        console.log("Failed deletes:", failedDeletes);
      }
      
      res.json({ 
        success: true, 
        deleted: successCount,
        total: numericIds.length,
        failed: failedDeletes.length > 0 ? failedDeletes : undefined
      });
    } catch (error) {
      console.error("Bulk delete error:", error);
      res.status(500).json({ error: "Failed to delete materials" });
    }
  });

  // Delete single material (must be defined after bulk routes)
  // Clear all materials (dangerous operation) - must be before :id route
  app.delete("/api/materials/clear/all", async (req, res) => {
    try {
      const { clearAllMaterials } = await import("./clear-materials");
      const result = await clearAllMaterials();
      if (result.success) {
        res.json({ success: true, message: "All materials cleared" });
      } else {
        res.status(500).json({ error: result.error || "Failed to clear materials" });
      }
    } catch (error) {
      console.error("Error in clear all materials route:", error);
      res.status(500).json({ error: "Failed to clear materials" });
    }
  });

  app.delete("/api/materials/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid material ID" });
      }
      const success = await storage.deleteMaterial(id);
      if (!success) {
        return res.status(404).json({ error: "Material not found" });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Error deleting material:", error);
      res.status(500).json({ error: "Failed to delete material" });
    }
  });

  // Search materials
  app.get("/api/materials/search/:query", async (req, res) => {
    try {
      const query = req.params.query;
      const materials = await storage.searchMaterials(query);
      res.json(materials);
    } catch (error) {
      res.status(500).json({ error: "Failed to search materials" });
    }
  });

  // Get materials by category
  app.get("/api/materials/category/:category", async (req, res) => {
    try {
      const category = req.params.category;
      const materials = await storage.getMaterialsByCategory(category);
      res.json(materials);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch materials by category" });
    }
  });

  // Get low stock materials
  app.get("/api/materials/status/low-stock", async (req, res) => {
    try {
      const materials = await storage.getLowStockMaterials();
      res.json(materials);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch low stock materials" });
    }
  });

  // Get stock statistics
  app.get("/api/stats", async (req, res) => {
    try {
      const stats = await storage.getStockStats();
      res.json(stats);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch statistics" });
    }
  });

  // Get material consumption data for analytics
  app.get("/api/consumption", async (req, res) => {
    try {
      const consumption = await storage.getMaterialConsumption();
      res.json(consumption);
    } catch (error) {
      console.error("Error fetching consumption data:", error);
      res.status(500).json({ error: "Failed to fetch consumption data" });
    }
  });

  // COGS and Product Management Routes
  
  // Get all products
  app.get("/api/products", async (req, res) => {
    try {
      const products = await storage.getProducts();
      res.json(products);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  // Create new product
  app.post("/api/products", async (req, res) => {
    try {
      const validatedData = insertProductSchema.parse(req.body);
      const product = await storage.createProduct(validatedData);
      res.status(201).json(product);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to create product" });
    }
  });

  // Get product SKUs with product names
  app.get("/api/product-skus", async (req, res) => {
    try {
      const productSkus = await storage.getProductSkus();
      const products = await storage.getProducts();
      const productMap = new Map(products.map(p => [p.id, p.name]));
      const skusWithNames = productSkus.map(sku => ({
        ...sku,
        productName: productMap.get(sku.productId) || 'Unknown'
      }));
      res.json(skusWithNames);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch product SKUs" });
    }
  });

  // Get product SKUs by product
  app.get("/api/products/:productId/skus", async (req, res) => {
    try {
      const productId = parseInt(req.params.productId);
      const productSkus = await storage.getProductSkusByProduct(productId);
      res.json(productSkus);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch product SKUs" });
    }
  });

  // Create new product SKU
  app.post("/api/product-skus", async (req, res) => {
    try {
      const validatedData = insertProductSkuSchema.parse(req.body);
      const productSku = await storage.createProductSku(validatedData);
      res.status(201).json(productSku);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to create product SKU" });
    }
  });

  // Material consumption routes
  app.get("/api/material-consumption", async (req, res) => {
    try {
      const consumption = await storage.getMaterialConsumption();
      res.json(consumption);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch material consumption" });
    }
  });

  // Record material consumption
  app.post("/api/material-consumption", async (req, res) => {
    try {
      const validatedData = insertMaterialConsumptionSchema.parse(req.body);
      const consumption = await storage.consumeMaterial(validatedData);
      res.status(201).json(consumption);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to record material consumption" });
    }
  });

  // Get material remaining quantity
  app.get("/api/materials/:id/remaining", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const remaining = await storage.getMaterialRemainingQuantity(id);
      res.json({ remaining });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch remaining quantity" });
    }
  });

  // Get consumption by material
  app.get("/api/materials/:id/consumption", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const consumption = await storage.getConsumptionByMaterial(id);
      res.json(consumption);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch consumption data" });
    }
  });

  // Material SKU management routes
  app.get("/api/materials/:materialId/skus", async (req, res) => {
    try {
      const materialId = parseInt(req.params.materialId);
      const skus = await storage.getMaterialSkus(materialId);
      res.json(skus);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch material SKUs" });
    }
  });

  app.post("/api/materials/:materialId/skus", async (req, res) => {
    try {
      const materialId = parseInt(req.params.materialId);
      const validatedData = insertMaterialSkuSchema.parse({
        ...req.body,
        materialId
      });

      // Check if SKU already exists
      const existingSku = await storage.getMaterialByAnySku(validatedData.sku);
      if (existingSku) {
        return res.status(400).json({ error: "SKU already exists" });
      }

      const sku = await storage.createMaterialSku(validatedData);
      res.status(201).json(sku);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to create material SKU" });
    }
  });

  app.patch("/api/material-skus/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const validatedData = updateMaterialSkuSchema.parse(req.body);

      // Check if new SKU already exists for different material SKU
      if (validatedData.sku) {
        const existingSku = await storage.getMaterialByAnySku(validatedData.sku);
        if (existingSku && existingSku.sku.id !== id) {
          return res.status(400).json({ error: "SKU already exists" });
        }
      }

      const sku = await storage.updateMaterialSku(id, validatedData);
      if (!sku) {
        return res.status(404).json({ error: "Material SKU not found" });
      }
      res.json(sku);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to update material SKU" });
    }
  });

  app.delete("/api/material-skus/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const success = await storage.deleteMaterialSku(id);
      if (!success) {
        return res.status(404).json({ error: "Material SKU not found" });
      }
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to delete material SKU" });
    }
  });

  // User management routes
  
  // Get all users
  app.get("/api/users", async (req, res) => {
    try {
      const users = await userStorage.getUsers();
      // Remove passwords from response
      const safeUsers = users.map(({ password, ...user }) => user);
      res.json(safeUsers);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch users" });
    }
  });

  // Get user by ID
  app.get("/api/users/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const user = await userStorage.getUserById(id);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      // Remove password from response
      const { password, ...safeUser } = user;
      res.json(safeUser);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch user" });
    }
  });

  // Create new user
  app.post("/api/users", async (req, res) => {
    try {
      const validatedData = insertUserSchema.parse(req.body);
      
      // Check if email already exists
      const existingUser = await userStorage.getUserByEmail(validatedData.email);
      if (existingUser) {
        return res.status(400).json({ error: "Email already exists" });
      }

      const user = await userStorage.createUser({
        ...validatedData,
        password: req.body.password // Include password for creation
      });
      
      // Remove password from response
      const { password, ...safeUser } = user;
      res.status(201).json(safeUser);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to create user" });
    }
  });

  // Update user
  app.put("/api/users/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const validatedData = updateUserSchema.parse(req.body);
      
      // Check if user exists
      const existingUser = await userStorage.getUserById(id);
      if (!existingUser) {
        return res.status(404).json({ error: "User not found" });
      }
      
      // Check if email is being updated and if it already exists
      if (validatedData.email && validatedData.email !== existingUser.email) {
        const emailExists = await userStorage.getUserByEmail(validatedData.email);
        if (emailExists) {
          return res.status(400).json({ error: "Email already exists" });
        }
      }

      const user = await userStorage.updateUser(id, validatedData);
      // Remove password from response
      const { password, ...safeUser } = user;
      res.json(safeUser);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      res.status(500).json({ error: "Failed to update user" });
    }
  });

  // Delete user (soft delete)
  app.delete("/api/users/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      
      // Check if user exists
      const existingUser = await userStorage.getUserById(id);
      if (!existingUser) {
        return res.status(404).json({ error: "User not found" });
      }

      await userStorage.deleteUser(id);
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to delete user" });
    }
  });

  // Get user permissions
  app.get("/api/users/:id/permissions", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const permissions = await userStorage.getUserPermissions(id);
      res.json(permissions);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch user permissions" });
    }
  });

  // Add user permission
  app.post("/api/users/:id/permissions", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { permission, resource } = req.body;
      
      if (!permission || !resource) {
        return res.status(400).json({ error: "Permission and resource are required" });
      }

      const userPermission = await userStorage.addUserPermission(id, permission, resource);
      res.status(201).json(userPermission);
    } catch (error) {
      res.status(500).json({ error: "Failed to add user permission" });
    }
  });

  // Remove user permission
  app.delete("/api/users/:id/permissions", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { permission, resource } = req.body;
      
      if (!permission || !resource) {
        return res.status(400).json({ error: "Permission and resource are required" });
      }

      await userStorage.removeUserPermission(id, permission, resource);
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: "Failed to remove user permission" });
    }
  });

  // Check user permission
  app.get("/api/users/:id/permissions/:resource/:permission", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { resource, permission } = req.params;
      
      const hasPermission = await userStorage.hasPermission(id, permission, resource);
      res.json({ hasPermission });
    } catch (error) {
      res.status(500).json({ error: "Failed to check user permission" });
    }
  });

  // Get available roles
  app.get("/api/roles", (req, res) => {
    res.json(roles);
  });

  // Prediction routes
  app.get("/api/predictions", async (req, res) => {
    try {
      const predictions = await predictionService.calculatePredictions();
      res.json(predictions);
    } catch (error) {
      console.error("Error fetching predictions:", error);
      res.status(500).json({ error: "Failed to fetch predictions" });
    }
  });

  app.get("/api/prediction-insights", async (req, res) => {
    try {
      const insights = await predictionService.generateInsights();
      res.json(insights);
    } catch (error) {
      console.error("Error generating insights:", error);
      res.status(500).json({ error: "Failed to generate insights" });
    }
  });

  app.get("/api/usage-patterns/:materialId", async (req, res) => {
    try {
      const materialId = parseInt(req.params.materialId);
      if (isNaN(materialId)) {
        return res.status(400).json({ error: "Invalid material ID" });
      }
      
      const patterns = await predictionService.getUsagePatterns(materialId);
      res.json(patterns);
    } catch (error) {
      console.error("Error fetching usage patterns:", error);
      res.status(500).json({ error: "Failed to fetch usage patterns" });
    }
  });

  // Activity log routes
  app.get("/api/activity-logs", async (req, res) => {
    try {
      const logs = await storage.getActivityLogs();
      res.json(logs);
    } catch (error) {
      console.error("Error fetching activity logs:", error);
      res.status(500).json({ message: "Failed to fetch activity logs" });
    }
  });

  app.post("/api/activity-logs", async (req, res) => {
    try {
      const logData = req.body;
      const newLog = await storage.createActivityLog(logData);
      res.status(201).json(newLog);
    } catch (error) {
      console.error("Error creating activity log:", error);
      res.status(500).json({ message: "Failed to create activity log" });
    }
  });

  // Stock movement routes
  app.get("/api/stock-movements", async (req, res) => {
    try {
      const materialId = req.query.materialId ? parseInt(req.query.materialId as string) : undefined;
      const movements = await storage.getStockMovements(materialId);
      res.json(movements);
    } catch (error) {
      console.error("Error fetching stock movements:", error);
      res.status(500).json({ error: "Failed to fetch stock movements" });
    }
  });

  app.post("/api/stock-movements", async (req, res) => {
    try {
      const validatedData = insertStockMovementSchema.parse(req.body);
      const movement = await storage.createStockMovement(validatedData);
      res.status(201).json(movement);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ error: "Invalid data", details: error.errors });
      }
      console.error("Error creating stock movement:", error);
      res.status(500).json({ error: "Failed to create stock movement" });
    }
  });

  app.get("/api/daily-movements", async (req, res) => {
    try {
      const days = req.query.days ? parseInt(req.query.days as string) : 30;
      const movements = await storage.getAggregatedDailyMovements(days);
      res.json(movements);
    } catch (error) {
      console.error("Error fetching daily movements:", error);
      res.status(500).json({ error: "Failed to fetch daily movements" });
    }
  });

  app.get("/api/stock-movement-stats", async (req, res) => {
    try {
      const days = req.query.days ? parseInt(req.query.days as string) : 30;
      const dailyMovements = await storage.getAggregatedDailyMovements(days);
      
      const totalInbound = dailyMovements.reduce((sum, d) => sum + d.totalInbound, 0);
      const totalOutbound = dailyMovements.reduce((sum, d) => sum + d.totalOutbound, 0);
      const avgDailyInbound = dailyMovements.length > 0 ? totalInbound / dailyMovements.length : 0;
      const avgDailyOutbound = dailyMovements.length > 0 ? totalOutbound / dailyMovements.length : 0;
      
      res.json({
        totalInbound,
        totalOutbound,
        avgDailyInbound: Math.round(avgDailyInbound * 100) / 100,
        avgDailyOutbound: Math.round(avgDailyOutbound * 100) / 100,
        netChange: totalInbound - totalOutbound,
        daysAnalyzed: dailyMovements.length,
        dailyMovements
      });
    } catch (error) {
      console.error("Error fetching stock movement stats:", error);
      res.status(500).json({ error: "Failed to fetch stock movement stats" });
    }
  });

  app.get("/api/stock-movement-stats/products", async (req, res) => {
    try {
      const days = req.query.days ? parseInt(req.query.days as string) : 30;
      const productStats = await storage.getProductMovementStats(days);
      res.json(productStats);
    } catch (error) {
      console.error("Error fetching product movement stats:", error);
      res.status(500).json({ error: "Failed to fetch product movement stats" });
    }
  });

  app.get("/api/product-restock", async (req, res) => {
    try {
      const restockData = await storage.getProductRestockData();
      res.json(restockData);
    } catch (error) {
      console.error("Error fetching product restock data:", error);
      res.status(500).json({ error: "Failed to fetch product restock data" });
    }
  });

  app.get("/api/channel-orders/stats", async (req, res) => {
    try {
      const days = req.query.days ? parseInt(req.query.days as string) : 30;
      const stats = await storage.getChannelOrderStats(days);
      const totalOrders = stats.reduce((sum, s) => sum + s.totalOrders, 0);
      const totalRevenue = stats.reduce((sum, s) => sum + s.totalRevenue, 0);
      const totalForecast = stats.reduce((sum, s) => sum + s.forecastedDemand, 0);
      
      res.json({
        channels: stats,
        summary: {
          totalOrders,
          totalRevenue,
          totalForecast,
          channelCount: stats.length,
          daysAnalyzed: days,
        }
      });
    } catch (error) {
      console.error("Error fetching channel order stats:", error);
      res.status(500).json({ error: "Failed to fetch channel order stats" });
    }
  });

  app.get("/api/channel-orders/daily", async (req, res) => {
    try {
      const days = req.query.days ? parseInt(req.query.days as string) : 30;
      const dailyOrders = await storage.getDailyChannelOrders(days);
      res.json(dailyOrders);
    } catch (error) {
      console.error("Error fetching daily channel orders:", error);
      res.status(500).json({ error: "Failed to fetch daily channel orders" });
    }
  });

  app.get("/api/channel-product-sales", async (req, res) => {
    try {
      const range = (req.query.range as string) || 'm';
      if (!['d', 'w', 'm'].includes(range)) {
        return res.status(400).json({ error: "Invalid range. Use 'd', 'w', or 'm'" });
      }
      const channelSales = await storage.getChannelProductSales(range as 'd' | 'w' | 'm');
      const totalQuantity = channelSales.reduce((sum, c) => sum + c.totalQuantity, 0);
      const totalRevenue = channelSales.reduce((sum, c) => sum + c.totalRevenue, 0);
      const totalForecast = channelSales.reduce((sum, c) => sum + c.forecast, 0);
      
      res.json({
        channels: channelSales,
        summary: {
          totalQuantity,
          totalRevenue,
          totalForecast,
          channelCount: channelSales.length,
          range,
        }
      });
    } catch (error) {
      console.error("Error fetching channel product sales:", error);
      res.status(500).json({ error: "Failed to fetch channel product sales" });
    }
  });

  app.get("/api/top-product-sales", async (req, res) => {
    try {
      const range = (req.query.range as string) || 'm';
      if (!['d', 'w', 'm'].includes(range)) {
        return res.status(400).json({ error: "Invalid range. Use 'd', 'w', or 'm'" });
      }
      const data = await storage.getTopProductSales(range as 'd' | 'w' | 'm');
      res.json({ ...data, range });
    } catch (error) {
      console.error("Error fetching top product sales:", error);
      res.status(500).json({ error: "Failed to fetch top product sales" });
    }
  });

  // Dashboard API endpoints
  app.get("/api/dashboard/orders", async (req, res) => {
    try {
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;
      const data = await storage.getOrders(startDate, endDate);
      res.json(data);
    } catch (error) {
      console.error("Error fetching orders:", error);
      res.status(500).json({ error: "Failed to fetch orders" });
    }
  });

  app.get("/api/dashboard/wip", async (req, res) => {
    try {
      const data = await storage.getWipInventory();
      res.json(data);
    } catch (error) {
      console.error("Error fetching WIP inventory:", error);
      res.status(500).json({ error: "Failed to fetch WIP inventory" });
    }
  });

  app.get("/api/dashboard/shelf", async (req, res) => {
    try {
      const data = await storage.getShelfInventory();
      res.json(data);
    } catch (error) {
      console.error("Error fetching shelf inventory:", error);
      res.status(500).json({ error: "Failed to fetch shelf inventory" });
    }
  });

  app.get("/api/dashboard/lookup/:productSkuId", async (req, res) => {
    try {
      const productSkuId = parseInt(req.params.productSkuId);
      if (isNaN(productSkuId)) {
        return res.status(400).json({ error: "Invalid product SKU ID" });
      }
      const data = await storage.lookupProductLocation(productSkuId);
      if (!data) {
        return res.status(404).json({ error: "Product SKU not found" });
      }
      res.json(data);
    } catch (error) {
      console.error("Error looking up product location:", error);
      res.status(500).json({ error: "Failed to lookup product location" });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
