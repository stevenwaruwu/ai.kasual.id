import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { 
  TrendingUp, 
  TrendingDown, 
  AlertTriangle, 
  Clock, 
  Package, 
  Calendar,
  RefreshCw,
  Search,
  Filter,
  ChevronDown,
  ShoppingCart,
  Layers,
  ArrowUpDown,
  X,
  ArrowDownToLine,
  ArrowUpFromLine,
  Activity,
  Bell,
  BarChart3,
  CheckCircle,
  XCircle,
  Scissors,
  Sparkles,
  PackageCheck,
  ClipboardList,
  LayoutGrid,
  List,
  Download,
  Truck
} from "lucide-react";
import * as XLSX from "xlsx";
import { useToast } from "@/hooks/use-toast";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { InventoryPrediction, PredictionInsights } from "@shared/prediction-types";
import type { MaterialWithSkus } from "@shared/schema";
import { format, addDays, isAfter, isBefore, parseISO } from "date-fns";
import { ChatAgent } from "./chat-agent";

interface StockMovementStats {
  totalInbound: number;
  totalOutbound: number;
  avgDailyInbound: number;
  avgDailyOutbound: number;
  netChange: number;
  daysAnalyzed: number;
  dailyMovements: { date: string; totalInbound: number; totalOutbound: number }[];
}

interface ProductMovementStats {
  productId: number;
  productName: string;
  thumbnailUrl: string | null;
  totalInbound: number;
  totalOutbound: number;
  netChange: number;
  priority: 'high' | 'normal';
  lastMovementAt: string | null;
  sizes: {
    size: string;
    sku: string;
    inbound: number;
    outbound: number;
    netChange: number;
  }[];
}

interface ProductRestockData {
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
}

interface ChannelProductSalesResponse {
  channels: {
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
  }[];
  summary: {
    totalQuantity: number;
    totalRevenue: number;
    totalForecast: number;
    channelCount: number;
    range: string;
  };
}

interface TopProductSalesResponse {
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
  range: string;
}

interface DashboardOrdersResponse {
  orders: {
    id: number;
    orderNumber: string;
    channel: string;
    status: string;
    totalAmount: number;
    customerName: string | null;
    notes: string | null;
    orderDate: string;
    completedAt: string | null;
    createdAt: string | null;
    updatedAt: string | null;
    items: {
      productSkuId: number;
      productName: string;
      size: string;
      quantity: number;
      unitPrice: number;
    }[];
  }[];
  summary: {
    totalOrders: number;
    pendingOrders: number;
    completedOrders: number;
    totalRevenue: number;
  };
}

const channelDeadlineHours: Record<string, number> = {
  'Shopee A': 24,
  'Shopee B': 24,
  'Shopee SG': 48,
  'Shopee MY': 48,
  'TikTok': 12,
  'Lazada': 24,
  'Own Website': 72,
  'Blibli': 24,
  'Offline Event': 4,
};

type WipProcess = 'planning' | 'cutting' | 'sewing' | 'finishing' | 'done';

interface DashboardWipResponse {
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
    startedAt: string | null;
    expectedCompletionAt: string | null;
    process?: WipProcess;
  }[];
  summary: {
    totalItems: number;
    totalQuantity: number;
  };
}

interface DashboardShelfResponse {
  items: {
    id: number;
    productId: number;
    productName: string;
    thumbnailUrl: string | null;
    size: string;
    sku: string;
    quantity: number;
    location: string | null;
    lastRestockedAt: string | null;
  }[];
  summary: {
    totalItems: number;
    totalQuantity: number;
  };
}

interface ProductLocationLookup {
  productId: number;
  productName: string;
  size: string;
  sku: string;
  wipQuantity: number;
  shelfQuantity: number;
  pendingOrderQuantity: number;
}

type PriorityFilter = "all" | "critical" | "high" | "medium" | "low";
type SortOption = "priority" | "daysLeft" | "quantity" | "reorderDate" | "name";
type DateFilter = "all" | "week" | "twoWeeks" | "month" | "custom";

interface FilterState {
  search: string;
  priority: PriorityFilter;
  category: string;
  dateFilter: DateFilter;
  sortBy: SortOption;
  sortOrder: "asc" | "desc";
}

export function PredictionsDashboard() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("dashboard");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [channelProductRange, setChannelProductRange] = useState<'d' | 'w' | 'm'>('m');
  const [topProductRange, setTopProductRange] = useState<'d' | 'w' | 'm'>('w');
  const [orderDateRange, setOrderDateRange] = useState<'today' | 'week' | 'month' | '3months' | 'custom' | 'all'>('month');
  const [customOrderDate, setCustomOrderDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [productLookupQuery, setProductLookupQuery] = useState('');
  const [selectedProductForLookup, setSelectedProductForLookup] = useState<number | null>(null);
  const [shelfSearchQuery, setShelfSearchQuery] = useState('');
  const [shelfCategoryFilter, setShelfCategoryFilter] = useState('all');
  const [shelfRestockFilter, setShelfRestockFilter] = useState(false);
  const [shelfDateFilter, setShelfDateFilter] = useState<Date | null>(null);
  const [showShelfDatePicker, setShowShelfDatePicker] = useState(false);
  const [shelfViewMode, setShelfViewMode] = useState<'card' | 'list'>('card');
  const [wipSearchQuery, setWipSearchQuery] = useState('');
  const [selectedWipProcess, setSelectedWipProcess] = useState<WipProcess | 'all'>('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'processing' | 'completed'>('all');
  const [orderAvailabilityFilter, setOrderAvailabilityFilter] = useState<'all' | 'stock_ready' | 'no_stock'>('all');
  const [orderChannelFilter, setOrderChannelFilter] = useState<string>('all');
  const [forecastRange, setForecastRange] = useState<'d' | 'w' | 'm' | 'custom'>('w');
  const [forecastCustomDays, setForecastCustomDays] = useState<number>(14);
  const [forecastSearchQuery, setForecastSearchQuery] = useState('');
  const [showForecastDatePicker, setShowForecastDatePicker] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    search: "",
    priority: "all",
    category: "all",
    dateFilter: "all",
    sortBy: "priority",
    sortOrder: "asc",
  });

  const { data: predictions = [], isLoading: predictionsLoading, refetch: refetchPredictions } = useQuery<InventoryPrediction[]>({
    queryKey: ["/api/predictions"],
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: insights, isLoading: insightsLoading, refetch: refetchInsights } = useQuery<PredictionInsights>({
    queryKey: ["/api/prediction-insights"],
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: materials = [] } = useQuery<MaterialWithSkus[]>({
    queryKey: ["/api/materials"],
  });

  const { data: stockMovementStats, isLoading: movementStatsLoading, refetch: refetchMovementStats } = useQuery<StockMovementStats>({
    queryKey: ["/api/stock-movement-stats"],
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: productMovementStats = [], isLoading: productMovementLoading, refetch: refetchProductMovements } = useQuery<ProductMovementStats[]>({
    queryKey: ["/api/stock-movement-stats/products"],
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: productRestockData = [], isLoading: restockLoading } = useQuery<ProductRestockData[]>({
    queryKey: ["/api/product-restock"],
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: channelProductSales, isLoading: channelProductSalesLoading } = useQuery<ChannelProductSalesResponse>({
    queryKey: [`/api/channel-product-sales?range=${channelProductRange}`],
    refetchInterval: 5 * 60 * 1000,
  });

  const { data: topProductSales, isLoading: topProductSalesLoading } = useQuery<TopProductSalesResponse>({
    queryKey: [`/api/top-product-sales?range=${topProductRange}`],
    refetchInterval: 5 * 60 * 1000,
  });

  // Dashboard queries
  const getOrderDateParams = () => {
    const now = new Date();
    let startDate: string | undefined;
    let endDate: string | undefined;
    
    if (orderDateRange === 'today') {
      const startOfDay = new Date(now);
      startOfDay.setHours(0, 0, 0, 0);
      startDate = startOfDay.toISOString();
    } else if (orderDateRange === 'week') {
      const d = new Date(now);
      d.setDate(d.getDate() - 7);
      startDate = d.toISOString();
    } else if (orderDateRange === 'month') {
      const d = new Date(now);
      d.setDate(d.getDate() - 30);
      startDate = d.toISOString();
    } else if (orderDateRange === '3months') {
      const d = new Date(now);
      d.setDate(d.getDate() - 90);
      startDate = d.toISOString();
    } else if (orderDateRange === 'custom' && customOrderDate) {
      const startOfDay = new Date(customOrderDate);
      startOfDay.setHours(0, 0, 0, 0);
      startDate = startOfDay.toISOString();
      const endOfDay = new Date(customOrderDate);
      endOfDay.setHours(23, 59, 59, 999);
      endDate = endOfDay.toISOString();
    }
    let params = '';
    if (startDate) params += `?startDate=${encodeURIComponent(startDate)}`;
    if (endDate) params += `${params ? '&' : '?'}endDate=${encodeURIComponent(endDate)}`;
    return params;
  };

  const { data: dashboardOrders, isLoading: ordersLoading } = useQuery<DashboardOrdersResponse>({
    queryKey: ['/api/dashboard/orders', orderDateRange, customOrderDate?.toISOString()],
    queryFn: async () => {
      const params = getOrderDateParams();
      const response = await fetch(`/api/dashboard/orders${params}`);
      if (!response.ok) throw new Error('Failed to fetch orders');
      return response.json();
    },
    refetchInterval: 30 * 1000,
  });

  const { data: wipData, isLoading: wipLoading } = useQuery<DashboardWipResponse>({
    queryKey: ['/api/dashboard/wip'],
    refetchInterval: 30 * 1000,
  });

  const { data: shelfData, isLoading: shelfLoading } = useQuery<DashboardShelfResponse>({
    queryKey: ['/api/dashboard/shelf'],
    refetchInterval: 30 * 1000,
  });

  const { data: productSkusList } = useQuery<{ id: number; sku: string; size: string; productId: number; productName?: string }[]>({
    queryKey: ['/api/product-skus'],
  });

  const { data: productLookupResult, isLoading: lookupLoading } = useQuery<ProductLocationLookup>({
    queryKey: ['/api/dashboard/lookup', selectedProductForLookup],
    enabled: !!selectedProductForLookup,
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/lookup/${selectedProductForLookup}`);
      if (!response.ok) throw new Error('Product not found');
      return response.json();
    },
  });

  const filteredProductsForLookup = useMemo(() => {
    if (!productSkusList || !productLookupQuery) return [];
    const query = productLookupQuery.toLowerCase();
    return productSkusList.filter(p => 
      p.sku.toLowerCase().includes(query) || 
      (p.productName && p.productName.toLowerCase().includes(query))
    ).slice(0, 10);
  }, [productSkusList, productLookupQuery]);

  const categories = useMemo(() => {
    const cats = new Set(materials.map(m => m.category));
    return ["all", ...Array.from(cats)];
  }, [materials]);

  const totalRestockQuantity = useMemo(() => {
    return productRestockData.reduce((sum, product) => sum + product.totalRestockQty, 0);
  }, [productRestockData]);

  const orderStats = useMemo(() => {
    if (!dashboardOrders?.orders || !shelfData?.items || !wipData?.items) {
      return { currentOrders: 0, noStockOrders: 0, urgentOrders: 0 };
    }

    const pendingAndProcessing = dashboardOrders.orders.filter(
      o => o.status === 'pending' || o.status === 'processing'
    );
    const currentOrders = pendingAndProcessing.length;

    const noStockOrders = pendingAndProcessing.filter(order => {
      return order.items.some(item => {
        const shelfItem = shelfData.items.find(
          s => s.productName === item.productName && s.size === item.size
        );
        const wipItem = wipData.items.find(
          w => w.productName === item.productName && w.size === item.size
        );
        const shelfQty = shelfItem?.quantity || 0;
        const wipQty = wipItem?.quantity || 0;
        return shelfQty + wipQty < item.quantity;
      });
    }).length;

    const now = new Date();
    const urgentOrders = pendingAndProcessing.filter(order => {
      const orderDate = new Date(order.orderDate);
      const deadlineHours = channelDeadlineHours[order.channel] || 24;
      const deadlineTime = new Date(orderDate.getTime() + deadlineHours * 60 * 60 * 1000);
      const hoursRemaining = (deadlineTime.getTime() - now.getTime()) / (1000 * 60 * 60);
      return hoursRemaining <= 3 && hoursRemaining > 0;
    }).length;

    return { currentOrders, noStockOrders, urgentOrders };
  }, [dashboardOrders, shelfData, wipData]);

  const wipProcessStats = useMemo(() => {
    if (!wipData?.items) {
      return { planning: 0, cutting: 0, sewing: 0, finishing: 0, done: 0 };
    }
    
    const processes: WipProcess[] = ['planning', 'cutting', 'sewing', 'finishing', 'done'];
    const stats: Record<WipProcess, number> = { planning: 0, cutting: 0, sewing: 0, finishing: 0, done: 0 };
    
    // Only count internal production items
    wipData.items.forEach((item, index) => {
      if (item.productionType === 'external') return;
      const process = item.process || processes[index % 5];
      stats[process] += item.quantity;
    });
    
    return stats;
  }, [wipData]);

  const wipItemsWithProcess = useMemo(() => {
    if (!wipData?.items) return [];
    const processes: WipProcess[] = ['cutting', 'sewing', 'finishing', 'done'];
    return wipData.items
      .filter(item => item.productionType !== 'external')
      .map((item, index) => ({
        ...item,
        process: item.process || processes[index % 4]
      }));
  }, [wipData]);

  const externalWipItems = useMemo(() => {
    if (!wipData?.items) return [];
    return wipData.items.filter(item => item.productionType === 'external');
  }, [wipData]);

  const externalWipStats = useMemo(() => {
    const totalItems = externalWipItems.length;
    const totalQuantity = externalWipItems.reduce((sum, item) => sum + item.quantity, 0);
    const byVendor = externalWipItems.reduce((acc, item) => {
      const vendor = item.vendorName || 'Unknown';
      if (!acc[vendor]) acc[vendor] = { items: 0, quantity: 0 };
      acc[vendor].items++;
      acc[vendor].quantity += item.quantity;
      return acc;
    }, {} as Record<string, { items: number; quantity: number }>);
    return { totalItems, totalQuantity, byVendor };
  }, [externalWipItems]);

  const materialCategoryMap = useMemo(() => {
    const map = new Map<number, { category: string; skus: string[]; supplier?: string | null }>();
    materials.forEach(m => {
      map.set(m.id, {
        category: m.category,
        skus: m.skus?.map(s => s.sku) || [],
        supplier: m.supplierName
      });
    });
    return map;
  }, [materials]);

  const exportToExcel = (data: unknown[], filename: string) => {
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Data");
    XLSX.writeFile(wb, `${filename}_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    toast({ title: "Export successful", description: `${filename} exported to Excel` });
  };

  const exportOrders = () => {
    if (!dashboardOrders?.orders) return;
    const data = dashboardOrders.orders.map(order => ({
      OrderNumber: order.orderNumber,
      Channel: order.channel,
      Customer: order.customerName || '-',
      Status: order.status,
      OrderDate: format(new Date(order.orderDate), 'yyyy-MM-dd HH:mm'),
      Items: order.items.map(i => `${i.productName} (${i.size}) x${i.quantity}`).join('; '),
      TotalQuantity: order.items.reduce((sum, i) => sum + i.quantity, 0),
    }));
    exportToExcel(data, 'Orders');
  };

  const exportWip = () => {
    if (!wipData?.items) return;
    const data = wipItemsWithProcess.map(item => ({
      Product: item.productName,
      SKU: item.sku,
      Size: item.size,
      Process: item.process,
      Quantity: item.quantity,
      BatchNumber: item.batchNumber || '-',
    }));
    exportToExcel(data, 'WIP_Inventory');
  };

  const exportShelf = () => {
    if (!shelfData?.items) return;
    const productMap: Record<number, { productName: string; sku: string; sizes: Record<string, number>; total: number }> = {};
    shelfData.items.forEach(item => {
      if (!productMap[item.productId]) {
        productMap[item.productId] = { productName: item.productName, sku: item.sku, sizes: {}, total: 0 };
      }
      productMap[item.productId].sizes[item.size] = (productMap[item.productId].sizes[item.size] || 0) + item.quantity;
      productMap[item.productId].total += item.quantity;
    });
    const data = Object.values(productMap).map(p => ({
      Product: p.productName,
      SKU: p.sku,
      S: p.sizes['S'] || 0,
      M: p.sizes['M'] || 0,
      L: p.sizes['L'] || 0,
      XL: p.sizes['XL'] || 0,
      XXL: p.sizes['XXL'] || 0,
      TotalStock: p.total,
    }));
    exportToExcel(data, 'Shelf_Inventory');
  };

  const exportTrends = () => {
    if (!productForecastData.length) return;
    const data = productForecastData.map((p) => ({
      Product: p.productName,
      CurrentStock: p.shelfStock,
      InWIP: p.wipStock,
      PendingOrders: p.pendingDemand,
      AvgDailySales: p.avgDailySales.toFixed(1),
      ForecastDemand: p.forecastDemand,
      NetPosition: p.netPosition,
      DaysOfStock: p.daysOfStock,
      Status: p.status,
    }));
    exportToExcel(data, 'Product_Forecast');
  };

  const forecastDays = forecastRange === 'd' ? 1 : forecastRange === 'w' ? 7 : forecastRange === 'm' ? 30 : forecastCustomDays;

  const productForecastData = useMemo(() => {
    if (!shelfData?.items || !wipData?.items || !dashboardOrders?.orders) return [];

    const productMap: Record<number, {
      productId: number;
      productName: string;
      thumbnailUrl: string | null;
      shelfStock: number;
      wipStock: number;
      pendingDemand: number;
      completedOrders: number;
      avgDailySales: number;
      forecastDemand: number;
      netPosition: number;
      daysOfStock: number;
      status: 'critical' | 'low' | 'ok' | 'excess';
    }> = {};

    shelfData.items.forEach(item => {
      if (!productMap[item.productId]) {
        productMap[item.productId] = {
          productId: item.productId,
          productName: item.productName,
          thumbnailUrl: item.thumbnailUrl,
          shelfStock: 0,
          wipStock: 0,
          pendingDemand: 0,
          completedOrders: 0,
          avgDailySales: 0,
          forecastDemand: 0,
          netPosition: 0,
          daysOfStock: 0,
          status: 'ok'
        };
      }
      productMap[item.productId].shelfStock += item.quantity;
    });

    wipData.items.forEach(item => {
      if (!productMap[item.productId]) {
        productMap[item.productId] = {
          productId: item.productId,
          productName: item.productName,
          thumbnailUrl: item.thumbnailUrl,
          shelfStock: 0,
          wipStock: 0,
          pendingDemand: 0,
          completedOrders: 0,
          avgDailySales: 0,
          forecastDemand: 0,
          netPosition: 0,
          daysOfStock: 0,
          status: 'ok'
        };
      }
      productMap[item.productId].wipStock += item.quantity;
    });

    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    dashboardOrders.orders.forEach(order => {
      order.items.forEach(orderItem => {
        const productId = shelfData.items.find(s => s.productName === orderItem.productName)?.productId ||
                         wipData.items.find(w => w.productName === orderItem.productName)?.productId;
        if (!productId) return;

        if (!productMap[productId]) {
          productMap[productId] = {
            productId,
            productName: orderItem.productName,
            thumbnailUrl: null,
            shelfStock: 0,
            wipStock: 0,
            pendingDemand: 0,
            completedOrders: 0,
            avgDailySales: 0,
            forecastDemand: 0,
            netPosition: 0,
            daysOfStock: 0,
            status: 'ok'
          };
        }

        if (order.status === 'pending' || order.status === 'processing') {
          productMap[productId].pendingDemand += orderItem.quantity;
        }
        
        if (order.status === 'completed' && new Date(order.orderDate) >= thirtyDaysAgo) {
          productMap[productId].completedOrders += orderItem.quantity;
        }
      });
    });

    Object.values(productMap).forEach(product => {
      product.avgDailySales = product.completedOrders / 30;
      product.forecastDemand = Math.round(product.avgDailySales * forecastDays);
      product.netPosition = product.shelfStock + product.wipStock - product.pendingDemand - product.forecastDemand;
      product.daysOfStock = product.avgDailySales > 0 
        ? Math.round((product.shelfStock + product.wipStock - product.pendingDemand) / product.avgDailySales)
        : 999;
      
      if (product.netPosition < 0) {
        product.status = 'critical';
      } else if (product.daysOfStock < 7) {
        product.status = 'low';
      } else if (product.daysOfStock > 60) {
        product.status = 'excess';
      } else {
        product.status = 'ok';
      }
    });

    let results = Object.values(productMap).sort((a, b) => a.netPosition - b.netPosition);
    
    if (forecastSearchQuery) {
      const query = forecastSearchQuery.toLowerCase();
      results = results.filter(p => p.productName.toLowerCase().includes(query));
    }

    return results;
  }, [shelfData, wipData, dashboardOrders, forecastDays, forecastSearchQuery]);

  const filteredAndSortedPredictions = useMemo(() => {
    let result = [...predictions];

    if (filters.search) {
      const searchLower = filters.search.toLowerCase();
      result = result.filter(p => {
        const materialInfo = materialCategoryMap.get(p.materialId);
        const skuMatch = materialInfo?.skus.some(sku => sku.toLowerCase().includes(searchLower));
        return p.materialName.toLowerCase().includes(searchLower) || skuMatch;
      });
    }

    if (filters.priority !== "all") {
      result = result.filter(p => p.criticalityLevel === filters.priority);
    }

    if (filters.category !== "all") {
      result = result.filter(p => {
        const materialInfo = materialCategoryMap.get(p.materialId);
        return materialInfo?.category === filters.category;
      });
    }

    if (filters.dateFilter !== "all") {
      const now = new Date();
      let cutoffDate: Date;
      
      switch (filters.dateFilter) {
        case "week":
          cutoffDate = addDays(now, 7);
          break;
        case "twoWeeks":
          cutoffDate = addDays(now, 14);
          break;
        case "month":
          cutoffDate = addDays(now, 30);
          break;
        default:
          cutoffDate = addDays(now, 365);
      }

      result = result.filter(p => {
        if (!p.recommendedReorderDate) return filters.dateFilter === "all";
        const reorderDate = new Date(p.recommendedReorderDate);
        return isBefore(reorderDate, cutoffDate);
      });
    }

    result.sort((a, b) => {
      let comparison = 0;
      
      switch (filters.sortBy) {
        case "priority":
          const priorityOrder = { critical: 0, high: 1, medium: 2, low: 3 };
          comparison = priorityOrder[a.criticalityLevel] - priorityOrder[b.criticalityLevel];
          break;
        case "daysLeft":
          comparison = (a.daysUntilEmpty || 999) - (b.daysUntilEmpty || 999);
          break;
        case "quantity":
          comparison = a.currentStock - b.currentStock;
          break;
        case "reorderDate":
          const aDate = a.recommendedReorderDate ? new Date(a.recommendedReorderDate).getTime() : Infinity;
          const bDate = b.recommendedReorderDate ? new Date(b.recommendedReorderDate).getTime() : Infinity;
          comparison = aDate - bDate;
          break;
        case "name":
          comparison = a.materialName.localeCompare(b.materialName);
          break;
      }

      return filters.sortOrder === "asc" ? comparison : -comparison;
    });

    return result;
  }, [predictions, filters, materialCategoryMap]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (filters.search) count++;
    if (filters.priority !== "all") count++;
    if (filters.category !== "all") count++;
    if (filters.dateFilter !== "all") count++;
    return count;
  }, [filters]);

  const clearFilters = () => {
    setFilters({
      search: "",
      priority: "all",
      category: "all",
      dateFilter: "all",
      sortBy: "priority",
      sortOrder: "asc",
    });
  };

  const getCriticalityColor = (level: string) => {
    switch (level) {
      case 'critical': return 'bg-red-500';
      case 'high': return 'bg-orange-500';
      case 'medium': return 'bg-yellow-500';
      case 'low': return 'bg-green-500';
      default: return 'bg-gray-500';
    }
  };

  const getCriticalityBadgeVariant = (level: string) => {
    switch (level) {
      case 'critical': return 'destructive';
      case 'high': return 'secondary';
      case 'medium': return 'outline';
      case 'low': return 'default';
      default: return 'secondary';
    }
  };

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case 'increasing': return <TrendingUp className="w-4 h-4 text-red-500" />;
      case 'decreasing': return <TrendingDown className="w-4 h-4 text-green-500" />;
      default: return <div className="w-4 h-4 bg-gray-300 dark:bg-gray-600 rounded-full" />;
    }
  };

  const handleRefresh = () => {
    refetchPredictions();
    refetchInsights();
    refetchMovementStats();
    refetchProductMovements();
  };

  if (predictionsLoading || insightsLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-8 space-y-4">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-purple-600"></div>
        <span className="text-gray-600 dark:text-gray-400">Analyzing inventory patterns...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
            Restock Predictions
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Smart restocking suggestions based on usage patterns
          </p>
        </div>
        <Button
          onClick={handleRefresh}
          variant="outline"
          size="sm"
          className="flex items-center space-x-2"
          data-testid="button-refresh-predictions"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Refresh</span>
        </Button>
      </div>


      <Card className="p-4">
        <div className="flex items-center gap-2 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              placeholder="Search materials, SKUs, orders..."
              value={filters.search}
              onChange={(e) => {
                const value = e.target.value;
                setFilters(prev => ({ ...prev, search: value }));
                
                // Fuzzy search: also update order search query for cross-tab searching
                setOrderSearchQuery(value);
                
                // Auto-switch to dashboard if search matches an order
                if (value.length >= 2 && dashboardOrders?.orders) {
                  const matchingOrder = dashboardOrders.orders.find(order => 
                    order.orderNumber.toLowerCase().includes(value.toLowerCase()) ||
                    order.customerName?.toLowerCase().includes(value.toLowerCase()) ||
                    order.channel.toLowerCase().includes(value.toLowerCase())
                  );
                  if (matchingOrder) {
                    setActiveTab('dashboard');
                  }
                }
              }}
              className="pl-10"
              data-testid="input-search-predictions"
            />
          </div>
          <Button
            variant={filtersOpen ? "secondary" : "outline"}
            size="icon"
            onClick={() => setFiltersOpen(!filtersOpen)}
            className="relative shrink-0"
            data-testid="button-toggle-filters"
          >
            <Filter className="w-4 h-4" />
            {activeFiltersCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-purple-600 text-white text-xs rounded-full flex items-center justify-center">
                {activeFiltersCount}
              </span>
            )}
          </Button>
        </div>

        <Collapsible open={filtersOpen} onOpenChange={setFiltersOpen}>
          <CollapsibleContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Priority</label>
                <Select
                  value={filters.priority}
                  onValueChange={(value: PriorityFilter) => setFilters(prev => ({ ...prev, priority: value }))}
                >
                  <SelectTrigger data-testid="select-priority">
                    <SelectValue placeholder="All Priorities" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Priorities</SelectItem>
                    <SelectItem value="critical">Critical</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="low">Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Category</label>
                <Select
                  value={filters.category}
                  onValueChange={(value) => setFilters(prev => ({ ...prev, category: value }))}
                >
                  <SelectTrigger data-testid="select-category">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map(cat => (
                      <SelectItem key={cat} value={cat}>
                        {cat === "all" ? "All Categories" : cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Reorder Within</label>
                <Select
                  value={filters.dateFilter}
                  onValueChange={(value: DateFilter) => setFilters(prev => ({ ...prev, dateFilter: value }))}
                >
                  <SelectTrigger data-testid="select-date-filter">
                    <SelectValue placeholder="Any Date" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any Date</SelectItem>
                    <SelectItem value="week">Next 7 Days</SelectItem>
                    <SelectItem value="twoWeeks">Next 14 Days</SelectItem>
                    <SelectItem value="month">Next 30 Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-400">Sort By</label>
                <Select
                  value={filters.sortBy}
                  onValueChange={(value: SortOption) => setFilters(prev => ({ ...prev, sortBy: value }))}
                >
                  <SelectTrigger data-testid="select-sort">
                    <SelectValue placeholder="Sort by..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="priority">Priority</SelectItem>
                    <SelectItem value="daysLeft">Days Left</SelectItem>
                    <SelectItem value="quantity">Current Stock</SelectItem>
                    <SelectItem value="reorderDate">Reorder Date</SelectItem>
                    <SelectItem value="name">Name</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {activeFiltersCount > 0 && (
              <div className="flex items-center justify-between pt-2 border-t">
                <span className="text-sm text-gray-600 dark:text-gray-400">
                  {filteredAndSortedPredictions.length} of {predictions.length} materials
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="text-red-600 hover:text-red-700 hover:bg-red-50"
                  data-testid="button-clear-filters"
                >
                  <X className="w-4 h-4 mr-1" />
                  Clear Filters
                </Button>
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {/* AI Prediction Baseline - Conversational Card */}
      <Card className="p-4" data-testid="card-ai-baseline">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-gradient-to-br from-purple-500 to-indigo-600 rounded-lg">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">AI Inventory Assistant</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Real-time stock analysis</p>
          </div>
        </div>
        
        <div className="space-y-3">
          {/* Greeting Message */}
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div className="flex-1 bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-tl-md px-4 py-3">
              <p className="text-sm text-gray-700 dark:text-gray-300">
                <span className="text-gray-500 dark:text-gray-400">
                  {format(new Date(), 'EEEE, d MMM, HH:mm')}
                </span>
                <span className="mx-2">•</span>
                <span>Hey! Here's your quick inventory summary:</span>
              </p>
            </div>
          </div>

          {/* Orders Summary */}
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex-1 bg-blue-50 dark:bg-blue-900/20 rounded-2xl rounded-tl-md px-4 py-3 border border-blue-100 dark:border-blue-800/50">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                <span>You have </span>
                <button 
                  onClick={() => setActiveTab('dashboard')}
                  className="font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {orderStats.currentOrders} orders
                </button>
                <span> right now — </span>
                <button 
                  onClick={() => {
                    setActiveTab('dashboard');
                    setOrderStatusFilter('pending');
                  }}
                  className="font-bold text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  {dashboardOrders?.summary.pendingOrders || 0} pending
                </button>
                {orderStats.noStockOrders > 0 ? (
                  <>
                    <span> and </span>
                    <button 
                      onClick={() => {
                        setActiveTab('dashboard');
                        setOrderAvailabilityFilter('no_stock');
                      }}
                      className="font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {orderStats.noStockOrders} need attention
                    </button>
                    <span> (no stock available).</span>
                  </>
                ) : (
                  <span>. All orders have stock ready!</span>
                )}
                {/* Deadline info */}
                {orderStats.urgentOrders > 0 && (
                  <span className="block mt-2 text-xs">
                    <Clock className="w-3 h-3 inline mr-1 text-red-500" />
                    <span className="text-red-600 dark:text-red-400 font-medium">
                      {orderStats.urgentOrders} urgent order{orderStats.urgentOrders > 1 ? 's' : ''} (deadline &lt;3h)
                    </span>
                  </span>
                )}
                {(() => {
                  if (!dashboardOrders?.orders) return null;
                  const now = new Date();
                  const pendingOrders = dashboardOrders.orders.filter(o => o.status === 'pending' || o.status === 'processing');
                  if (pendingOrders.length === 0) return null;
                  
                  // Find the nearest deadline using reduce
                  const result = pendingOrders.reduce<{ deadline: Date | null; channel: string }>((acc, order) => {
                    const orderDate = new Date(order.orderDate);
                    const deadlineHours = channelDeadlineHours[order.channel] || 24;
                    const deadline = new Date(orderDate.getTime() + deadlineHours * 60 * 60 * 1000);
                    if (!acc.deadline || deadline < acc.deadline) {
                      return { deadline, channel: order.channel };
                    }
                    return acc;
                  }, { deadline: null, channel: '' });
                  
                  if (!result.deadline) return null;
                  
                  const deadlineTime = result.deadline.getTime();
                  const hoursRemaining = Math.max(0, (deadlineTime - now.getTime()) / (1000 * 60 * 60));
                  const isOverdue = deadlineTime < now.getTime();
                  const isUrgent = hoursRemaining <= 3;
                  const isWarning = hoursRemaining <= 12;
                  
                  // Don't show nearest deadline if we already showed urgent orders above
                  if (orderStats.urgentOrders > 0 && isUrgent) return null;
                  
                  let timeText = '';
                  if (isOverdue) {
                    timeText = 'overdue!';
                  } else if (hoursRemaining < 1) {
                    timeText = `${Math.round(hoursRemaining * 60)}m left`;
                  } else if (hoursRemaining < 24) {
                    timeText = `${Math.round(hoursRemaining)}h left`;
                  } else {
                    const days = Math.floor(hoursRemaining / 24);
                    const hrs = Math.round(hoursRemaining % 24);
                    timeText = `${days}d ${hrs}h left`;
                  }
                  
                  return (
                    <span className="block mt-2 text-xs">
                      <Clock className={`w-3 h-3 inline mr-1 ${isWarning ? 'text-orange-500' : 'text-gray-400'}`} />
                      <span className={isWarning ? 'text-orange-600 dark:text-orange-400' : 'text-gray-500'}>
                        Next deadline: {timeText}
                      </span>
                      <span className="text-gray-400"> ({result.channel})</span>
                    </span>
                  );
                })()}
              </p>
            </div>
          </div>

          {/* Stock Status */}
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-green-100 dark:bg-green-900/50 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 text-green-600 dark:text-green-400" />
            </div>
            <div className="flex-1 bg-green-50 dark:bg-green-900/20 rounded-2xl rounded-tl-md px-4 py-3 border border-green-100 dark:border-green-800/50">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                <span>Looking at your </span>
                <button 
                  onClick={() => setActiveTab('inventory')}
                  className="font-medium text-orange-600 dark:text-orange-400 hover:underline cursor-pointer"
                >
                  WIP
                </button>
                <span> and </span>
                <button 
                  onClick={() => setActiveTab('shelf')}
                  className="font-medium text-green-600 dark:text-green-400 hover:underline cursor-pointer"
                >
                  Shelf
                </button>
                <span> inventory, </span>
                {(() => {
                  if (!dashboardOrders?.orders || !shelfData?.items || !wipData?.items) return <span>loading...</span>;
                  const productsWithNoStock = new Set<string>();
                  dashboardOrders.orders.forEach(order => {
                    order.items.forEach(item => {
                      const shelfItem = shelfData.items.find(
                        s => s.productName === item.productName && s.size === item.size
                      );
                      const wipItem = wipData.items.find(
                        w => w.productName === item.productName && w.size === item.size
                      );
                      const shelfQty = shelfItem?.quantity || 0;
                      const wipQty = wipItem?.quantity || 0;
                      if (shelfQty < item.quantity && wipQty === 0) {
                        productsWithNoStock.add(`${item.productName}-${item.size}`);
                      }
                    });
                  });
                  const count = productsWithNoStock.size;
                  if (count === 0) {
                    return <span className="text-green-600 dark:text-green-400 font-medium">all your order items are covered!</span>;
                  }
                  return (
                    <>
                      <button 
                        onClick={() => {
                          setActiveTab('shelf');
                          setShelfRestockFilter(true);
                        }}
                        className="font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                      >
                        {count} products
                      </button>
                      <span> have zero stock anywhere.</span>
                    </>
                  );
                })()}
              </p>
            </div>
          </div>

          {/* WIP Planning Recommendations */}
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-purple-100 dark:bg-purple-900/50 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            </div>
            <div className="flex-1 bg-purple-50 dark:bg-purple-900/20 rounded-2xl rounded-tl-md px-4 py-3 border border-purple-100 dark:border-purple-800/50">
              <p className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                <span className="font-medium text-purple-600 dark:text-purple-400">Need to plan for WIP:</span>
                <span> </span>
              {(() => {
                if (!dashboardOrders?.orders || !shelfData?.items || !wipData?.items) {
                  return <span className="text-gray-500">loading...</span>;
                }
                
                // Get all current orders (pending + processing)
                const currentOrders = dashboardOrders.orders.filter(o => o.status === 'pending' || o.status === 'processing');
                
                if (currentOrders.length === 0) {
                  return <span className="text-green-600 dark:text-green-400 font-medium">no active orders!</span>;
                }
                
                // Find products from orders that have no shelf stock and not in WIP
                const planningNeeds: Record<string, { 
                  product: string; 
                  size: string; 
                  orderDemand: number;
                  shelfQty: number;
                  wipQty: number;
                  needToPlan: number;
                  orderCount: number;
                }> = {};
                
                currentOrders.forEach(order => {
                  order.items.forEach(item => {
                    const key = `${item.productName}-${item.size}`;
                    if (!planningNeeds[key]) {
                      const shelfItem = shelfData.items.find(
                        s => s.productName === item.productName && s.size === item.size
                      );
                      const wipItems = wipData.items.filter(
                        w => w.productName === item.productName && w.size === item.size
                      );
                      const totalWipQty = wipItems.reduce((sum, w) => sum + w.quantity, 0);
                      
                      planningNeeds[key] = {
                        product: item.productName,
                        size: item.size,
                        orderDemand: 0,
                        shelfQty: shelfItem?.quantity || 0,
                        wipQty: totalWipQty,
                        needToPlan: 0,
                        orderCount: 0
                      };
                    }
                    planningNeeds[key].orderDemand += item.quantity;
                    planningNeeds[key].orderCount += 1;
                  });
                });
                
                // Calculate what needs to be planned: demand - shelf - wip
                Object.values(planningNeeds).forEach(need => {
                  const totalAvailable = need.shelfQty + need.wipQty;
                  need.needToPlan = Math.max(need.orderDemand - totalAvailable, 0);
                });
                
                // Filter products that need planning (no shelf stock AND not enough in WIP)
                const needsPlanning = Object.values(planningNeeds)
                  .filter(n => n.shelfQty === 0 && n.needToPlan > 0)
                  .sort((a, b) => b.orderDemand - a.orderDemand)
                  .slice(0, 5);
                
                if (needsPlanning.length === 0) {
                  return (
                    <span className="text-green-600 dark:text-green-400 font-medium">
                      all order items have stock or are in WIP!
                    </span>
                  );
                }
                
                const totalToPlan = needsPlanning.reduce((sum, n) => sum + n.needToPlan, 0);
                
                return (
                  <>
                    <button 
                      onClick={() => setActiveTab('inventory')}
                      className="font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {totalToPlan} units
                    </button>
                    <span> across </span>
                    <button 
                      onClick={() => setActiveTab('inventory')}
                      className="font-bold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      {needsPlanning.length} products
                    </button>
                    <span> (no shelf stock, not in WIP):</span>
                    <span className="block mt-2 space-y-1.5">
                      {needsPlanning.map((need, idx) => (
                        <span key={idx} className="flex items-center gap-2 text-sm bg-white/50 dark:bg-gray-900/30 rounded-lg px-2 py-1.5">
                          <span className="w-5 h-5 rounded-full bg-red-100 dark:bg-red-900/50 flex items-center justify-center text-xs font-bold text-red-600 dark:text-red-400 shrink-0">
                            {idx + 1}
                          </span>
                          <button 
                            onClick={() => {
                              setActiveTab('inventory');
                            }}
                            className="font-medium hover:underline cursor-pointer"
                          >
                            {need.product}
                          </button>
                          <span className="text-gray-500 text-xs">({need.size})</span>
                          <span className="ml-auto text-red-600 dark:text-red-400 font-bold">+{need.needToPlan}</span>
                          <span className="text-gray-400 text-xs hidden sm:inline">
                            (need {need.orderDemand} for {need.orderCount} order{need.orderCount > 1 ? 's' : ''})
                          </span>
                        </span>
                      ))}
                    </span>
                  </>
                );
              })()}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="dashboard" data-testid="tab-dashboard" className="flex items-center justify-center gap-1.5 px-2">
            <BarChart3 className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline text-xs">Dashboard</span>
          </TabsTrigger>
          <TabsTrigger value="inventory" data-testid="tab-inventory" className="flex items-center justify-center gap-1.5 px-2">
            <Clock className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline text-xs">WIP</span>
          </TabsTrigger>
          <TabsTrigger value="shelf" data-testid="tab-shelf" className="flex items-center justify-center gap-1.5 px-2">
            <Layers className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline text-xs">Shelf</span>
          </TabsTrigger>
          <TabsTrigger value="trends" data-testid="tab-trends" className="flex items-center justify-center gap-1.5 px-2">
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline text-xs">Trends</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="space-y-4 mt-4">
          {/* Order Stats Cards */}
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-3 sm:p-4" data-testid="card-current-orders">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg shrink-0">
                  <ShoppingCart className="w-5 h-5 text-blue-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">{orderStats.currentOrders}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">Active Orders</p>
                </div>
              </div>
            </Card>

            <Card 
              className="p-3 sm:p-4 cursor-pointer hover:shadow-md transition-shadow hover:ring-2 hover:ring-red-200 dark:hover:ring-red-800" 
              data-testid="card-no-stock-orders"
              onClick={() => {
                setOrderAvailabilityFilter('no_stock');
              }}
            >
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-lg shrink-0">
                  <XCircle className="w-5 h-5 text-red-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-red-600">{orderStats.noStockOrders}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">No Stock</p>
                </div>
              </div>
            </Card>

            <Card className="p-3 sm:p-4" data-testid="card-urgent-orders">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-lg shrink-0">
                  <Clock className="w-5 h-5 text-orange-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-orange-600">{orderStats.urgentOrders}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">Urgent (&lt;3h)</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Orders Section */}
          <Card className="p-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                  <ShoppingCart className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Orders</h3>
                  <p className="text-xs text-gray-500">
                    {dashboardOrders?.summary.totalOrders || 0} orders | 
                    {' '}{dashboardOrders?.summary.pendingOrders || 0} pending
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={exportOrders}
                  disabled={!dashboardOrders?.orders?.length}
                  className="h-8 text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-1" />
                  Export
                </Button>
                <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                  {(['today', 'week', 'month', '3months', 'all'] as const).map((range) => (
                    <button
                      key={range}
                      onClick={() => {
                        setOrderDateRange(range);
                        setShowDatePicker(false);
                      }}
                      className={`px-2 sm:px-3 py-1.5 text-xs font-medium transition-colors ${
                        orderDateRange === range
                          ? 'bg-blue-500 text-white'
                          : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      {range === 'today' ? 'Today' : range === 'week' ? '7D' : range === 'month' ? '30D' : range === '3months' ? '90D' : 'All'}
                    </button>
                  ))}
                </div>
                <Popover open={showDatePicker} onOpenChange={setShowDatePicker}>
                  <PopoverTrigger asChild>
                    <button
                      onClick={() => {
                        setOrderDateRange('custom');
                        setShowDatePicker(true);
                      }}
                      className={`px-2 sm:px-3 py-1.5 text-xs font-medium transition-colors rounded-lg border ${
                        orderDateRange === 'custom'
                          ? 'bg-blue-500 text-white border-blue-500'
                          : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5 inline-block mr-1" />
                      {orderDateRange === 'custom' && customOrderDate ? format(customOrderDate, 'MMM d') : 'Date'}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-3" align="end">
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Select date</p>
                      <Input
                        type="date"
                        value={customOrderDate ? format(customOrderDate, 'yyyy-MM-dd') : ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            setCustomOrderDate(new Date(e.target.value));
                            setOrderDateRange('custom');
                            setShowDatePicker(false);
                          }
                        }}
                        className="w-full"
                      />
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Search and Filters */}
            <div className="space-y-3 mb-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search by order ID..."
                  value={orderSearchQuery}
                  onChange={(e) => setOrderSearchQuery(e.target.value)}
                  className="pl-9 pr-8 h-9 text-sm"
                />
                {orderSearchQuery && (
                  <button
                    onClick={() => setOrderSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              
              <div className="flex flex-wrap gap-2">
                <Select value={orderStatusFilter} onValueChange={(v: 'all' | 'pending' | 'processing' | 'completed') => setOrderStatusFilter(v)}>
                  <SelectTrigger className="w-[130px] h-8 text-xs">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="processing">Processing</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={orderAvailabilityFilter} onValueChange={(v: 'all' | 'stock_ready' | 'no_stock') => setOrderAvailabilityFilter(v)}>
                  <SelectTrigger className="w-[130px] h-8 text-xs">
                    <SelectValue placeholder="Availability" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Stock</SelectItem>
                    <SelectItem value="stock_ready">Stock Ready</SelectItem>
                    <SelectItem value="no_stock">No Stock</SelectItem>
                  </SelectContent>
                </Select>

                <Select value={orderChannelFilter} onValueChange={setOrderChannelFilter}>
                  <SelectTrigger className="w-[130px] h-8 text-xs">
                    <SelectValue placeholder="Channel" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Channels</SelectItem>
                    <SelectItem value="Shopee A">Shopee A</SelectItem>
                    <SelectItem value="Shopee B">Shopee B</SelectItem>
                    <SelectItem value="Shopee SG">Shopee SG</SelectItem>
                    <SelectItem value="Shopee MY">Shopee MY</SelectItem>
                    <SelectItem value="TikTok">TikTok</SelectItem>
                    <SelectItem value="Lazada">Lazada</SelectItem>
                    <SelectItem value="Own Website">Own Website</SelectItem>
                    <SelectItem value="Blibli">Blibli</SelectItem>
                    <SelectItem value="Offline Event">Offline Event</SelectItem>
                  </SelectContent>
                </Select>

                {(orderSearchQuery || orderStatusFilter !== 'all' || orderAvailabilityFilter !== 'all' || orderChannelFilter !== 'all') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs text-gray-500"
                    onClick={() => {
                      setOrderSearchQuery('');
                      setOrderStatusFilter('all');
                      setOrderAvailabilityFilter('all');
                      setOrderChannelFilter('all');
                    }}
                  >
                    <X className="w-3 h-3 mr-1" />
                    Clear
                  </Button>
                )}
              </div>
            </div>

            {ordersLoading ? (
              <div className="h-48 flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : !dashboardOrders?.orders.length ? (
              <div className="h-48 flex flex-col items-center justify-center text-gray-500">
                <ShoppingCart className="w-12 h-12 mb-2 text-gray-300" />
                <p>No orders found</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[400px] overflow-y-auto">
                {dashboardOrders.orders
                  .filter((order) => {
                    if (orderSearchQuery && !order.orderNumber.toLowerCase().includes(orderSearchQuery.toLowerCase())) {
                      return false;
                    }
                    if (orderStatusFilter !== 'all' && order.status !== orderStatusFilter) {
                      return false;
                    }
                    if (orderChannelFilter !== 'all' && order.channel !== orderChannelFilter) {
                      return false;
                    }
                    if (orderAvailabilityFilter !== 'all') {
                      const allItemsHaveStock = order.items.every((item) => {
                        const shelfItem = shelfData?.items.find(
                          s => s.productName === item.productName && s.size === item.size
                        );
                        return shelfItem && shelfItem.quantity >= item.quantity;
                      });
                      if (orderAvailabilityFilter === 'stock_ready' && !allItemsHaveStock) return false;
                      if (orderAvailabilityFilter === 'no_stock' && allItemsHaveStock) return false;
                    }
                    return true;
                  })
                  .map((order) => {
                  const shortOrderNum = order.orderNumber.slice(-8);
                  return (
                    <div 
                      key={order.id}
                      className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg border border-gray-100 dark:border-gray-700"
                    >
                      <div className="flex items-start justify-between gap-3 mb-3">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-medium text-gray-900 dark:text-white">#{shortOrderNum}</span>
                            <Badge 
                              variant={order.status === 'completed' ? 'default' : order.status === 'processing' ? 'secondary' : 'outline'}
                              className={`text-xs ${order.status === 'pending' ? 'border-orange-500 text-orange-600' : ''}`}
                            >
                              {order.status}
                            </Badge>
                            {order.customerName && (
                              <span className="text-sm text-gray-700 dark:text-gray-300 font-medium">
                                {order.customerName}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-xs">{order.channel}</Badge>
                            <span className="text-xs text-gray-500">
                              {format(new Date(order.orderDate), 'MMM d, yyyy')}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {order.items.map((item, idx) => {
                          const shelfItem = shelfData?.items.find(
                            s => s.productName === item.productName && s.size === item.size
                          );
                          const hasStock = shelfItem && shelfItem.quantity >= item.quantity;
                          
                          return (
                            <span 
                              key={idx}
                              className={`text-xs px-2 py-1 rounded-md border flex items-center gap-1.5 ${
                                hasStock 
                                  ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800' 
                                  : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
                              }`}
                            >
                              {hasStock ? (
                                <CheckCircle className="w-3.5 h-3.5 text-green-600 dark:text-green-400" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                              )}
                              <span className={hasStock ? 'text-green-800 dark:text-green-300' : 'text-red-800 dark:text-red-300'}>
                                {item.productName}
                              </span>
                              <span className={hasStock ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}>
                                ({item.size})
                              </span>
                              <span className={`font-medium ${hasStock ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>
                                x{item.quantity}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                {dashboardOrders.orders.filter((order) => {
                  if (orderSearchQuery && !order.orderNumber.toLowerCase().includes(orderSearchQuery.toLowerCase())) return false;
                  if (orderStatusFilter !== 'all' && order.status !== orderStatusFilter) return false;
                  if (orderChannelFilter !== 'all' && order.channel !== orderChannelFilter) return false;
                  if (orderAvailabilityFilter !== 'all') {
                    const allItemsHaveStock = order.items.every((item) => {
                      const shelfItem = shelfData?.items.find(s => s.productName === item.productName && s.size === item.size);
                      return shelfItem && shelfItem.quantity >= item.quantity;
                    });
                    if (orderAvailabilityFilter === 'stock_ready' && !allItemsHaveStock) return false;
                    if (orderAvailabilityFilter === 'no_stock' && allItemsHaveStock) return false;
                  }
                  return true;
                }).length === 0 && (
                  <div className="p-8 text-center text-gray-500">
                    <ShoppingCart className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                    <p className="text-sm">No orders match your filters</p>
                  </div>
                )}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="inventory" className="space-y-4 mt-4">
          {/* Internal WIP Inventory */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/30 rounded-lg">
                  <Clock className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Internal Production</h3>
                  <p className="text-xs text-gray-500">
                    {wipItemsWithProcess.length} items | {wipItemsWithProcess.reduce((sum, i) => sum + i.quantity, 0)} units
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={exportWip}
                disabled={!wipData?.items?.length}
                className="h-8 text-xs"
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                Export
              </Button>
            </div>

            {/* Process Stage Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-4">
              <div 
                onClick={() => setSelectedWipProcess(selectedWipProcess === 'planning' ? 'all' : 'planning')}
                className={`p-3 rounded-lg cursor-pointer transition-all ${
                  selectedWipProcess === 'planning' 
                    ? 'bg-slate-100 dark:bg-slate-900/50 ring-2 ring-slate-500' 
                    : 'bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <ClipboardList className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Planning</span>
                </div>
                <p className="text-2xl font-bold text-slate-600 dark:text-slate-400">{wipProcessStats.planning}</p>
                <p className="text-xs text-gray-500">units</p>
              </div>

              <div 
                onClick={() => setSelectedWipProcess(selectedWipProcess === 'cutting' ? 'all' : 'cutting')}
                className={`p-3 rounded-lg cursor-pointer transition-all ${
                  selectedWipProcess === 'cutting' 
                    ? 'bg-blue-100 dark:bg-blue-900/50 ring-2 ring-blue-500' 
                    : 'bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Scissors className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Cutting</span>
                </div>
                <p className="text-2xl font-bold text-blue-600 dark:text-blue-400">{wipProcessStats.cutting}</p>
                <p className="text-xs text-gray-500">units</p>
              </div>

              <div 
                onClick={() => setSelectedWipProcess(selectedWipProcess === 'sewing' ? 'all' : 'sewing')}
                className={`p-3 rounded-lg cursor-pointer transition-all ${
                  selectedWipProcess === 'sewing' 
                    ? 'bg-purple-100 dark:bg-purple-900/50 ring-2 ring-purple-500' 
                    : 'bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Activity className="w-4 h-4 text-purple-600 dark:text-purple-400" />
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Sewing</span>
                </div>
                <p className="text-2xl font-bold text-purple-600 dark:text-purple-400">{wipProcessStats.sewing}</p>
                <p className="text-xs text-gray-500">units</p>
              </div>

              <div 
                onClick={() => setSelectedWipProcess(selectedWipProcess === 'finishing' ? 'all' : 'finishing')}
                className={`p-3 rounded-lg cursor-pointer transition-all ${
                  selectedWipProcess === 'finishing' 
                    ? 'bg-orange-100 dark:bg-orange-900/50 ring-2 ring-orange-500' 
                    : 'bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles className="w-4 h-4 text-orange-600 dark:text-orange-400" />
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Finishing</span>
                </div>
                <p className="text-2xl font-bold text-orange-600 dark:text-orange-400">{wipProcessStats.finishing}</p>
                <p className="text-xs text-gray-500">units</p>
              </div>

              <div 
                onClick={() => setSelectedWipProcess(selectedWipProcess === 'done' ? 'all' : 'done')}
                className={`p-3 rounded-lg cursor-pointer transition-all ${
                  selectedWipProcess === 'done' 
                    ? 'bg-green-100 dark:bg-green-900/50 ring-2 ring-green-500' 
                    : 'bg-gray-50 dark:bg-gray-800/50 hover:bg-gray-100 dark:hover:bg-gray-800'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <PackageCheck className="w-4 h-4 text-green-600 dark:text-green-400" />
                  <span className="text-xs font-medium text-gray-600 dark:text-gray-400">Done</span>
                </div>
                <p className="text-2xl font-bold text-green-600 dark:text-green-400">{wipProcessStats.done}</p>
                <p className="text-xs text-gray-500">units</p>
              </div>
            </div>

            {/* Search and Filter */}
            <div className="flex items-center gap-2 mb-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search by name or SKU..."
                  value={wipSearchQuery}
                  onChange={(e) => setWipSearchQuery(e.target.value)}
                  className="pl-9 pr-8 h-9 text-sm"
                />
                {wipSearchQuery && (
                  <button
                    onClick={() => setWipSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {selectedWipProcess !== 'all' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedWipProcess('all')}
                  className="h-9 text-xs"
                >
                  <X className="w-3 h-3 mr-1" />
                  Clear filter
                </Button>
              )}
            </div>

            {wipLoading ? (
              <div className="h-32 flex items-center justify-center">
                <RefreshCw className="w-5 h-5 animate-spin text-gray-400" />
              </div>
            ) : !wipData?.items.length ? (
              <div className="h-32 flex flex-col items-center justify-center text-gray-500">
                <Clock className="w-10 h-10 mb-2 text-gray-300" />
                <p className="text-sm">No items in production</p>
              </div>
            ) : (
              <div className="space-y-4 max-h-[450px] overflow-y-auto">
                {(() => {
                  const processColors: Record<WipProcess, { bg: string; text: string; border: string }> = {
                    planning: { bg: 'bg-slate-50 dark:bg-slate-900/30', text: 'text-slate-600 dark:text-slate-400', border: 'border-slate-200 dark:border-slate-700' },
                    cutting: { bg: 'bg-blue-50 dark:bg-blue-900/30', text: 'text-blue-600 dark:text-blue-400', border: 'border-blue-200 dark:border-blue-700' },
                    sewing: { bg: 'bg-purple-50 dark:bg-purple-900/30', text: 'text-purple-600 dark:text-purple-400', border: 'border-purple-200 dark:border-purple-700' },
                    finishing: { bg: 'bg-orange-50 dark:bg-orange-900/30', text: 'text-orange-600 dark:text-orange-400', border: 'border-orange-200 dark:border-orange-700' },
                    done: { bg: 'bg-green-50 dark:bg-green-900/30', text: 'text-green-600 dark:text-green-400', border: 'border-green-200 dark:border-green-700' },
                  };
                  const processIcons: Record<WipProcess, typeof ClipboardList> = {
                    planning: ClipboardList,
                    cutting: Scissors,
                    sewing: Activity,
                    finishing: Sparkles,
                    done: PackageCheck,
                  };

                  // Find batch numbers that have reached "done" status
                  const doneBatches = new Set<string>();
                  wipItemsWithProcess.forEach(item => {
                    if (item.process === 'done' && item.batchNumber) {
                      doneBatches.add(item.batchNumber);
                    }
                  });

                  // Filter items: if a batch has "done", remove earlier process stages for that batch
                  const filteredItems = wipItemsWithProcess.filter(item => {
                    // If this batch is done, only show "done" items (remove earlier stages)
                    if (item.batchNumber && doneBatches.has(item.batchNumber) && item.process !== 'done') {
                      return false;
                    }
                    if (selectedWipProcess !== 'all' && item.process !== selectedWipProcess) return false;
                    if (!wipSearchQuery) return true;
                    const query = wipSearchQuery.toLowerCase();
                    return item.productName.toLowerCase().includes(query) || item.sku.toLowerCase().includes(query);
                  });

                  const productGroups = filteredItems.reduce((acc, item) => {
                    const key = `${item.productName}-${item.process}`;
                    if (!acc[key]) {
                      acc[key] = {
                        productName: item.productName,
                        thumbnailUrl: item.thumbnailUrl,
                        process: item.process,
                        items: []
                      };
                    }
                    acc[key].items.push(item);
                    return acc;
                  }, {} as Record<string, { productName: string; thumbnailUrl: string | null; process: WipProcess; items: typeof filteredItems }>);

                  if (Object.keys(productGroups).length === 0) {
                    return (
                      <div className="p-4 text-center text-gray-500 text-sm">
                        No items match your filters
                      </div>
                    );
                  }

                  return Object.values(productGroups).map((group, idx) => {
                    const colors = processColors[group.process];
                    const ProcessIcon = processIcons[group.process];
                    const totalQty = group.items.reduce((sum, i) => sum + i.quantity, 0);

                    return (
                      <Card 
                        key={idx}
                        className={`p-4 border-l-4 ${colors.border}`}
                      >
                        <div className="flex items-start gap-3 mb-3">
                          {group.thumbnailUrl ? (
                            <img src={group.thumbnailUrl} alt={group.productName} className="w-12 h-12 rounded-lg object-cover" />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                              <Package className="w-6 h-6 text-gray-400" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <h4 className="font-semibold text-gray-900 dark:text-white truncate">{group.productName}</h4>
                            <div className="flex items-center gap-2 mt-1">
                              <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full ${colors.bg} ${colors.text} font-medium capitalize`}>
                                <ProcessIcon className="w-3 h-3" />
                                {group.process}
                              </span>
                              <span className="text-sm font-bold text-gray-700 dark:text-gray-300">{totalQty} units</span>
                            </div>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                          {group.items.map((item) => (
                            <div 
                              key={item.id}
                              className={`p-2 rounded-lg ${colors.bg} border ${colors.border}`}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">{item.size}</span>
                                <span className={`text-sm font-bold ${colors.text}`}>{item.quantity}</span>
                              </div>
                              <p className="text-xs text-gray-500 truncate">{item.sku}</p>
                              {item.batchNumber && (
                                <p className="text-xs text-gray-400 truncate mt-0.5">#{item.batchNumber}</p>
                              )}
                            </div>
                          ))}
                        </div>
                      </Card>
                    );
                  });
                })()}
              </div>
            )}
          </Card>

          {/* External Production WIP */}
          <Card className="p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
                  <Truck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">External Production</h3>
                  <p className="text-xs text-gray-500">
                    {externalWipStats.totalItems} items | {externalWipStats.totalQuantity} units
                  </p>
                </div>
              </div>
            </div>

            {externalWipItems.length === 0 ? (
              <div className="h-32 flex flex-col items-center justify-center text-gray-500">
                <Truck className="w-10 h-10 mb-2 text-gray-300" />
                <p className="text-sm">No items in external production</p>
              </div>
            ) : (
              <div className="space-y-4 max-h-[500px] overflow-y-auto">
                {(() => {
                  // Group by product with size breakdown
                  const productGroups = externalWipItems.reduce((acc, item) => {
                    if (!acc[item.productId]) {
                      acc[item.productId] = {
                        productId: item.productId,
                        productName: item.productName,
                        thumbnailUrl: item.thumbnailUrl,
                        vendorName: item.vendorName,
                        totalQuantity: 0,
                        batchNumber: item.batchNumber,
                        expectedCompletionAt: item.expectedCompletionAt,
                        sizes: {} as Record<string, number>,
                        startedAt: item.startedAt,
                      };
                    }
                    acc[item.productId].totalQuantity += item.quantity;
                    acc[item.productId].sizes[item.size] = (acc[item.productId].sizes[item.size] || 0) + item.quantity;
                    return acc;
                  }, {} as Record<number, {
                    productId: number;
                    productName: string;
                    thumbnailUrl: string | null;
                    vendorName: string | null;
                    totalQuantity: number;
                    batchNumber: string | null;
                    expectedCompletionAt: string | null;
                    sizes: Record<string, number>;
                    startedAt: string | null;
                  }>);

                  // Calculate status based on ETA
                  const getStatus = (eta: string | null, startedAt: string | null) => {
                    if (!eta) return { label: 'Pending', color: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300', progress: 0 };
                    const now = new Date();
                    const etaDate = new Date(eta);
                    const started = startedAt ? new Date(startedAt) : new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                    const totalDuration = etaDate.getTime() - started.getTime();
                    const elapsed = now.getTime() - started.getTime();
                    const progress = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
                    
                    const daysUntilEta = Math.ceil((etaDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
                    
                    if (daysUntilEta <= 0) return { label: 'Ready', color: 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-400', progress: 100 };
                    if (daysUntilEta <= 3) return { label: 'Finishing', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-400', progress };
                    if (daysUntilEta <= 7) return { label: 'In Progress', color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-400', progress };
                    return { label: 'Processing', color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-400', progress };
                  };

                  return Object.values(productGroups).map((product) => {
                    const status = getStatus(product.expectedCompletionAt, product.startedAt);
                    const daysRemaining = product.expectedCompletionAt 
                      ? Math.ceil((new Date(product.expectedCompletionAt).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))
                      : null;

                    return (
                      <Card 
                        key={product.productId}
                        className="p-4 border-l-4 border-indigo-500"
                      >
                        <div className="flex items-start gap-3 mb-3">
                          {product.thumbnailUrl ? (
                            <img src={product.thumbnailUrl} alt={product.productName} className="w-14 h-14 rounded-lg object-cover" />
                          ) : (
                            <div className="w-14 h-14 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                              <Package className="w-7 h-7 text-gray-400" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-semibold text-gray-900 dark:text-white">{product.productName}</h4>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${status.color}`}>
                                {status.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-xs text-gray-500 flex-wrap">
                              {product.batchNumber && (
                                <span className="text-gray-400">#{product.batchNumber}</span>
                              )}
                              <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                                {product.totalQuantity} units total
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Size Breakdown */}
                        <div className="grid grid-cols-5 gap-2 mb-3">
                          {['S', 'M', 'L', 'XL', 'XXL'].map((size) => {
                            const qty = product.sizes[size] || 0;
                            return (
                              <div 
                                key={size}
                                className={`rounded-lg p-2 text-center ${
                                  qty > 0 ? 'bg-indigo-50 dark:bg-indigo-900/30' : 'bg-gray-50 dark:bg-gray-800/30'
                                }`}
                              >
                                <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{size}</p>
                                <p className={`font-bold text-lg ${
                                  qty > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-gray-300 dark:text-gray-600'
                                }`}>
                                  {qty || '-'}
                                </p>
                              </div>
                            );
                          })}
                        </div>

                        {/* Supplier & Timeline */}
                        <div className="flex items-center justify-between gap-4 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="p-1.5 bg-indigo-100 dark:bg-indigo-900/50 rounded-lg shrink-0">
                              <Truck className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs text-gray-500">Supplier</p>
                              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                                {product.vendorName || 'Unknown'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <div className="p-1.5 bg-blue-100 dark:bg-blue-900/50 rounded-lg">
                              <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                            </div>
                            <div>
                              <p className="text-xs text-gray-500">Expected Delivery</p>
                              <p className="text-sm font-medium text-gray-900 dark:text-white">
                                {product.expectedCompletionAt 
                                  ? format(new Date(product.expectedCompletionAt), 'MMM d, yyyy')
                                  : 'TBD'}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            {daysRemaining !== null && (
                              <div className={`text-sm font-bold ${
                                daysRemaining <= 0 ? 'text-green-600' :
                                daysRemaining <= 3 ? 'text-blue-600' :
                                daysRemaining <= 7 ? 'text-orange-600' : 'text-gray-600'
                              }`}>
                                {daysRemaining <= 0 ? 'Ready!' : `${daysRemaining}d left`}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="mt-3">
                          <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                            <div 
                              className={`h-full rounded-full transition-all ${
                                status.label === 'Ready' ? 'bg-green-500' :
                                status.label === 'Finishing' ? 'bg-blue-500' :
                                status.label === 'In Progress' ? 'bg-orange-500' : 'bg-purple-500'
                              }`}
                              style={{ width: `${status.progress}%` }}
                            />
                          </div>
                          <p className="text-xs text-gray-400 mt-1 text-right">{Math.round(status.progress)}% complete</p>
                        </div>
                      </Card>
                    );
                  });
                })()}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="shelf" className="space-y-4 mt-4">
          {/* Shelf Summary Cards */}
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-3 sm:p-4">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-green-100 dark:bg-green-900/50 rounded-lg shrink-0">
                  <ArrowDownToLine className="w-5 h-5 text-green-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-green-600">{stockMovementStats?.avgDailyInbound?.toFixed(1) || 0}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">Avg Daily In</p>
                </div>
              </div>
            </Card>

            <Card className="p-3 sm:p-4">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-lg shrink-0">
                  <ArrowUpFromLine className="w-5 h-5 text-red-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-red-600">{stockMovementStats?.avgDailyOutbound?.toFixed(1) || 0}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">Avg Daily Out</p>
                </div>
              </div>
            </Card>

            <Card className="p-3 sm:p-4">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-lg shrink-0">
                  <AlertTriangle className="w-5 h-5 text-orange-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl sm:text-2xl font-bold text-orange-600">
                    {productRestockData.filter(p => p.totalRestockQty > 0 || p.priority === 'critical' || p.priority === 'low').length}
                  </p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 truncate">Need Restock</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Search, Category and Date Filter */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <Input
                placeholder="Search products..."
                value={shelfSearchQuery}
                onChange={(e) => setShelfSearchQuery(e.target.value)}
                className="pl-9 pr-8 h-9 text-sm"
              />
              {shelfSearchQuery && (
                <button
                  onClick={() => setShelfSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={exportShelf}
              disabled={!shelfData?.items?.length}
              className="h-9 text-xs"
            >
              <Download className="w-3.5 h-3.5 mr-1" />
              Export
            </Button>
            <Select value={shelfCategoryFilter} onValueChange={setShelfCategoryFilter}>
              <SelectTrigger className="w-full sm:w-[150px] h-9 text-sm">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {(() => {
                  const productCategories = new Set<string>();
                  shelfData?.items.forEach(item => {
                    const name = item.productName.toLowerCase();
                    if (name.includes('pant') || name.includes('trouser')) productCategories.add('Pants');
                    else if (name.includes('blazer') || name.includes('jacket')) productCategories.add('Blazers');
                    else if (name.includes('shirt') || name.includes('blouse')) productCategories.add('Shirts');
                    else if (name.includes('dress')) productCategories.add('Dresses');
                    else if (name.includes('skirt')) productCategories.add('Skirts');
                    else if (name.includes('coat')) productCategories.add('Coats');
                    else if (name.includes('sweater') || name.includes('cardigan')) productCategories.add('Knitwear');
                    else productCategories.add('Other');
                  });
                  return Array.from(productCategories).sort().map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ));
                })()}
              </SelectContent>
            </Select>
            <Popover open={showShelfDatePicker} onOpenChange={setShowShelfDatePicker}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={`h-9 text-sm ${shelfDateFilter ? 'border-blue-500 text-blue-600' : ''}`}
                >
                  <Calendar className="w-4 h-4 mr-1" />
                  {shelfDateFilter ? format(shelfDateFilter, 'MMM d, yyyy') : 'Stock Date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-3" align="end">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-gray-700 dark:text-gray-300">View stock position as of:</p>
                  <Input
                    type="date"
                    value={shelfDateFilter ? format(shelfDateFilter, 'yyyy-MM-dd') : ''}
                    onChange={(e) => {
                      if (e.target.value) {
                        setShelfDateFilter(new Date(e.target.value));
                        setShowShelfDatePicker(false);
                      }
                    }}
                    className="w-full"
                  />
                  {shelfDateFilter && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full text-xs text-gray-500"
                      onClick={() => {
                        setShelfDateFilter(null);
                        setShowShelfDatePicker(false);
                      }}
                    >
                      <X className="w-3 h-3 mr-1" />
                      Clear date
                    </Button>
                  )}
                </div>
              </PopoverContent>
            </Popover>
            <Button
              variant={shelfRestockFilter ? "default" : "outline"}
              size="sm"
              className={`h-9 text-sm ${shelfRestockFilter ? 'bg-orange-500 hover:bg-orange-600' : ''}`}
              onClick={() => setShelfRestockFilter(!shelfRestockFilter)}
            >
              <AlertTriangle className="w-4 h-4 mr-1" />
              Needs Restock
            </Button>
            {(shelfSearchQuery || shelfCategoryFilter !== 'all' || shelfDateFilter || shelfRestockFilter) && (
              <Button
                variant="ghost"
                size="sm"
                className="h-9 text-xs text-gray-500"
                onClick={() => {
                  setShelfSearchQuery('');
                  setShelfCategoryFilter('all');
                  setShelfDateFilter(null);
                  setShelfRestockFilter(false);
                }}
              >
                <X className="w-3 h-3 mr-1" />
                Clear
              </Button>
            )}
            {/* View Toggle */}
            <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
              <button
                onClick={() => setShelfViewMode('card')}
                className={`px-2.5 py-1.5 transition-colors ${
                  shelfViewMode === 'card'
                    ? 'bg-blue-500 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
                title="Card view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setShelfViewMode('list')}
                className={`px-2.5 py-1.5 transition-colors ${
                  shelfViewMode === 'list'
                    ? 'bg-blue-500 text-white'
                    : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
                title="List view"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Date filter indicator */}
          {shelfDateFilter && (
            <div className="flex items-center gap-2 text-sm text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 px-3 py-2 rounded-lg">
              <Calendar className="w-4 h-4" />
              <span>Showing stock position as of {format(shelfDateFilter, 'MMMM d, yyyy')}</span>
            </div>
          )}

          {/* Product Cards with Sizes */}
          {shelfLoading ? (
            <Card className="p-8 text-center">
              <RefreshCw className="w-12 h-12 mx-auto text-gray-400 mb-4 animate-spin" />
              <p className="text-gray-600 dark:text-gray-400">Loading shelf inventory...</p>
            </Card>
          ) : !shelfData?.items.length ? (
            <Card className="p-8 text-center">
              <Layers className="w-12 h-12 mx-auto text-gray-400 mb-4" />
              <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
                No Items on Shelf
              </h3>
              <p className="text-gray-600 dark:text-gray-400">
                Products will appear here when they're ready for sale
              </p>
            </Card>
          ) : (
            <div className="space-y-4">
              {(() => {
                // Group shelf items by productId
                const productGroups = shelfData.items.reduce((acc, item) => {
                  if (!acc[item.productId]) {
                    acc[item.productId] = {
                      productId: item.productId,
                      productName: item.productName,
                      thumbnailUrl: item.thumbnailUrl,
                      sizes: [],
                      totalStock: 0
                    };
                  }
                  acc[item.productId].sizes.push({
                    size: item.size,
                    sku: item.sku,
                    quantity: item.quantity,
                    location: item.location
                  });
                  acc[item.productId].totalStock += item.quantity;
                  return acc;
                }, {} as Record<number, { productId: number; productName: string; thumbnailUrl: string | null; sizes: { size: string; sku: string; quantity: number; location: string | null }[]; totalStock: number }>);

                // Helper to get category from product name
                const getProductCategory = (name: string): string => {
                  const lowerName = name.toLowerCase();
                  if (lowerName.includes('pant') || lowerName.includes('trouser')) return 'Pants';
                  if (lowerName.includes('blazer') || lowerName.includes('jacket')) return 'Blazers';
                  if (lowerName.includes('shirt') || lowerName.includes('blouse')) return 'Shirts';
                  if (lowerName.includes('dress')) return 'Dresses';
                  if (lowerName.includes('skirt')) return 'Skirts';
                  if (lowerName.includes('coat')) return 'Coats';
                  if (lowerName.includes('sweater') || lowerName.includes('cardigan')) return 'Knitwear';
                  return 'Other';
                };

                return Object.values(productGroups)
                  .filter(product => {
                    // Apply category filter
                    if (shelfCategoryFilter !== 'all') {
                      const productCategory = getProductCategory(product.productName);
                      if (productCategory !== shelfCategoryFilter) return false;
                    }
                    // Apply restock filter
                    if (shelfRestockFilter) {
                      const restockInfo = productRestockData.find(r => r.productId === product.productId);
                      const needsRestock = restockInfo && (restockInfo.totalRestockQty > 0 || restockInfo.priority === 'critical' || restockInfo.priority === 'low');
                      if (!needsRestock) return false;
                    }
                    // Apply search filter
                    if (!shelfSearchQuery) return true;
                    const query = shelfSearchQuery.toLowerCase();
                    return product.productName.toLowerCase().includes(query) ||
                           product.sizes.some(s => s.sku.toLowerCase().includes(query));
                  })
                  .map((product) => {
                    // Find restock data for this product
                    const restockInfo = productRestockData.find(r => r.productId === product.productId);
                    const needsRestock = restockInfo && (restockInfo.totalRestockQty > 0 || restockInfo.priority === 'critical' || restockInfo.priority === 'low');

                    // Card View
                    if (shelfViewMode === 'card') {
                      return (
                        <Card 
                          key={product.productId}
                          className="p-4 hover:shadow-md transition-shadow"
                        >
                          <div className="flex items-start gap-4">
                            {product.thumbnailUrl ? (
                              <img 
                                src={product.thumbnailUrl} 
                                alt={product.productName}
                                className="w-16 h-16 rounded-lg object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-16 h-16 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
                                <Package className="w-8 h-8 text-gray-400" />
                              </div>
                            )}
                            
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h4 className="font-semibold text-gray-900 dark:text-white text-lg">
                                    {product.productName}
                                  </h4>
                                  <Badge variant="outline" className="border-green-500 text-green-600">
                                    {product.totalStock} units
                                  </Badge>
                                  {needsRestock && (
                                    <Badge variant="destructive">
                                      <AlertTriangle className="w-3 h-3 mr-1" />
                                      Needs Restock
                                    </Badge>
                                  )}
                                </div>
                              </div>
                              
                              <div className="grid grid-cols-5 gap-2">
                                {['S', 'M', 'L', 'XL', 'XXL'].map((size) => {
                                  const sizeData = product.sizes.find(s => s.size === size);
                                  const restockSizeData = restockInfo?.sizes.find(s => s.size === size);
                                  return (
                                    <div 
                                      key={size}
                                      className={`rounded-lg p-3 text-center ${
                                        sizeData ? 'bg-gray-50 dark:bg-gray-800/50' : 'bg-gray-100/50 dark:bg-gray-900/30'
                                      }`}
                                    >
                                      <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">{size}</p>
                                      {sizeData ? (
                                        <>
                                          <p className={`font-bold text-lg ${
                                            sizeData.quantity < 20 ? 'text-red-600' : 
                                            sizeData.quantity < 50 ? 'text-orange-600' : 
                                            'text-gray-900 dark:text-white'
                                          }`}>
                                            {sizeData.quantity}
                                          </p>
                                          {sizeData.location && (
                                            <p className="text-xs text-gray-400">{sizeData.location}</p>
                                          )}
                                          {restockSizeData && restockSizeData.restockQty > 0 && (
                                            <p className="text-xs text-green-600 dark:text-green-400 font-medium">
                                              +{restockSizeData.restockQty}
                                            </p>
                                          )}
                                        </>
                                      ) : (
                                        <p className="text-gray-400 dark:text-gray-600 text-sm">-</p>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </Card>
                      );
                    }

                    // List View
                    return (
                      <div 
                        key={product.productId}
                        className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      >
                        {product.thumbnailUrl ? (
                          <img 
                            src={product.thumbnailUrl} 
                            alt={product.productName}
                            className="w-10 h-10 rounded-md object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-md bg-gray-200 dark:bg-gray-700 flex items-center justify-center shrink-0">
                            <Package className="w-5 h-5 text-gray-400" />
                          </div>
                        )}
                        
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-gray-900 dark:text-white truncate">
                              {product.productName}
                            </p>
                            {needsRestock && (
                              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {['S', 'M', 'L', 'XL', 'XXL'].map((size) => {
                            const sizeData = product.sizes.find(s => s.size === size);
                            return (
                              <div 
                                key={size}
                                className={`w-10 h-10 rounded text-center flex flex-col items-center justify-center ${
                                  sizeData ? 'bg-white dark:bg-gray-700' : 'bg-gray-200/50 dark:bg-gray-900/30'
                                }`}
                                title={sizeData?.location || undefined}
                              >
                                <span className="text-[10px] text-gray-500 dark:text-gray-400">{size}</span>
                                <span className={`text-sm font-bold ${
                                  !sizeData ? 'text-gray-300 dark:text-gray-600' :
                                  sizeData.quantity < 20 ? 'text-red-600' : 
                                  sizeData.quantity < 50 ? 'text-orange-600' : 
                                  'text-gray-900 dark:text-white'
                                }`}>
                                  {sizeData ? sizeData.quantity : '-'}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        <Badge variant="outline" className="border-green-500 text-green-600 shrink-0">
                          {product.totalStock}
                        </Badge>
                      </div>
                    );
                  });
              })()}
              {shelfSearchQuery && Object.values(
                shelfData.items.reduce((acc, item) => {
                  if (!acc[item.productId]) acc[item.productId] = item;
                  return acc;
                }, {} as Record<number, typeof shelfData.items[0]>)
              ).filter(item => {
                const query = shelfSearchQuery.toLowerCase();
                return item.productName.toLowerCase().includes(query) || item.sku.toLowerCase().includes(query);
              }).length === 0 && (
                <Card className="p-4 text-center text-gray-500 text-sm">
                  No products match your search
                </Card>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent value="trends" className="space-y-4 mt-4">
          <Card className="p-4" data-testid="card-product-forecast">
            <div className="flex flex-col gap-4 mb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-purple-100 dark:bg-purple-900/50 rounded-lg">
                    <TrendingUp className="w-5 h-5 text-purple-600" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900 dark:text-white">Product Forecast</h3>
                    <p className="text-xs text-gray-500">
                      {forecastRange === 'd' ? 'Next 1 day' : forecastRange === 'w' ? 'Next 7 days' : forecastRange === 'm' ? 'Next 30 days' : `Next ${forecastCustomDays} days`} forecast based on sales history
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={exportTrends}
                    disabled={!productForecastData.length}
                    className="h-8 text-xs"
                  >
                    <Download className="w-3.5 h-3.5 mr-1" />
                    Export
                  </Button>
                  <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                    {(['d', 'w', 'm'] as const).map((range) => (
                      <button
                        key={range}
                        onClick={() => {
                          setForecastRange(range);
                          setShowForecastDatePicker(false);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                          forecastRange === range
                            ? 'bg-purple-500 text-white'
                            : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }`}
                      >
                        {range === 'd' ? '1D' : range === 'w' ? '7D' : '30D'}
                      </button>
                    ))}
                  </div>
                  <Popover open={showForecastDatePicker} onOpenChange={setShowForecastDatePicker}>
                    <PopoverTrigger asChild>
                      <button
                        onClick={() => {
                          setForecastRange('custom');
                          setShowForecastDatePicker(true);
                        }}
                        className={`px-3 py-1.5 text-xs font-medium transition-colors rounded-lg border ${
                          forecastRange === 'custom'
                            ? 'bg-purple-500 text-white border-purple-500'
                            : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5 inline-block mr-1" />
                        {forecastRange === 'custom' ? `${forecastCustomDays}D` : 'Custom'}
                      </button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-3" align="end">
                      <div className="space-y-2">
                        <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Forecast days</p>
                        <Input
                          type="number"
                          min={1}
                          max={365}
                          value={forecastCustomDays}
                          onChange={(e) => {
                            const val = parseInt(e.target.value) || 7;
                            setForecastCustomDays(Math.min(365, Math.max(1, val)));
                          }}
                          className="w-24"
                        />
                        <Button
                          size="sm"
                          className="w-full"
                          onClick={() => {
                            setForecastRange('custom');
                            setShowForecastDatePicker(false);
                          }}
                        >
                          Apply
                        </Button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
              
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search products..."
                  value={forecastSearchQuery}
                  onChange={(e) => setForecastSearchQuery(e.target.value)}
                  className="pl-9 pr-8 h-9 text-sm"
                />
                {forecastSearchQuery && (
                  <button
                    onClick={() => setForecastSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
              <div className="bg-red-50 dark:bg-red-900/30 rounded-lg p-3 text-center">
                <p className="text-xl font-bold text-red-700 dark:text-red-300">
                  {productForecastData.filter(p => p.status === 'critical').length}
                </p>
                <p className="text-xs text-red-600 dark:text-red-400">Critical</p>
              </div>
              <div className="bg-orange-50 dark:bg-orange-900/30 rounded-lg p-3 text-center">
                <p className="text-xl font-bold text-orange-700 dark:text-orange-300">
                  {productForecastData.filter(p => p.status === 'low').length}
                </p>
                <p className="text-xs text-orange-600 dark:text-orange-400">Low Stock</p>
              </div>
              <div className="bg-green-50 dark:bg-green-900/30 rounded-lg p-3 text-center">
                <p className="text-xl font-bold text-green-700 dark:text-green-300">
                  {productForecastData.filter(p => p.status === 'ok').length}
                </p>
                <p className="text-xs text-green-600 dark:text-green-400">OK</p>
              </div>
              <div className="bg-blue-50 dark:bg-blue-900/30 rounded-lg p-3 text-center">
                <p className="text-xl font-bold text-blue-700 dark:text-blue-300">
                  {productForecastData.filter(p => p.status === 'excess').length}
                </p>
                <p className="text-xs text-blue-600 dark:text-blue-400">Excess</p>
              </div>
            </div>

            {!productForecastData.length ? (
              <div className="h-48 flex items-center justify-center text-gray-500">
                <p>{forecastSearchQuery ? 'No products match your search' : 'No product data available'}</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[400px] overflow-y-auto">
                {productForecastData.map((product) => {
                  const statusColors = {
                    critical: 'border-l-red-500 bg-red-50/50 dark:bg-red-900/10',
                    low: 'border-l-orange-500 bg-orange-50/50 dark:bg-orange-900/10',
                    ok: 'border-l-green-500 bg-green-50/50 dark:bg-green-900/10',
                    excess: 'border-l-blue-500 bg-blue-50/50 dark:bg-blue-900/10',
                  };
                  const statusLabels = {
                    critical: { label: 'Critical', class: 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-400' },
                    low: { label: 'Low Stock', class: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-400' },
                    ok: { label: 'OK', class: 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-400' },
                    excess: { label: 'Excess', class: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-400' },
                  };
                  
                  return (
                    <div 
                      key={product.productId}
                      className={`p-3 rounded-lg border-l-4 ${statusColors[product.status]}`}
                    >
                      <div className="flex items-start gap-3">
                        {product.thumbnailUrl ? (
                          <img 
                            src={product.thumbnailUrl} 
                            alt={product.productName}
                            className="w-10 h-10 rounded-md object-cover"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-md bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                            <Package className="w-5 h-5 text-gray-400" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                              {product.productName}
                            </p>
                            <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${statusLabels[product.status].class}`}>
                              {statusLabels[product.status].label}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            <div>
                              <span className="text-gray-500">Shelf:</span>
                              <span className="ml-1 font-medium text-gray-700 dark:text-gray-300">{product.shelfStock}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">WIP:</span>
                              <span className="ml-1 font-medium text-gray-700 dark:text-gray-300">{product.wipStock}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Pending:</span>
                              <span className="ml-1 font-medium text-orange-600">{product.pendingDemand}</span>
                            </div>
                            <div>
                              <span className="text-gray-500">Avg/day:</span>
                              <span className="ml-1 font-medium text-gray-700 dark:text-gray-300">{product.avgDailySales.toFixed(1)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className={`text-lg font-bold ${product.netPosition < 0 ? 'text-red-600' : 'text-green-600'}`}>
                            {product.netPosition > 0 ? '+' : ''}{product.netPosition}
                          </p>
                          <p className="text-xs text-gray-500">
                            {forecastDays}d forecast: {product.forecastDemand}
                          </p>
                          <p className="text-xs text-gray-400">
                            ~{product.daysOfStock === 999 ? '∞' : product.daysOfStock}d stock
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4" data-testid="card-channel-product-sales">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-lg">
                  <Layers className="w-5 h-5 text-orange-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Top Products by Channel</h3>
                  <p className="text-xs text-gray-500">
                    {channelProductRange === 'd' ? 'Last 24 hours' : channelProductRange === 'w' ? 'Last 7 days' : 'Last 30 days'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                  {(['d', 'w', 'm'] as const).map((range) => (
                    <button
                      key={range}
                      onClick={() => setChannelProductRange(range)}
                      className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                        channelProductRange === range
                          ? 'bg-orange-500 text-white'
                          : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                      }`}
                      data-testid={`filter-range-${range}`}
                    >
                      {range === 'd' ? 'D' : range === 'w' ? 'W' : 'M'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {channelProductSalesLoading ? (
              <div className="h-48 flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : !channelProductSales?.channels.length ? (
              <div className="h-48 flex items-center justify-center text-gray-500">
                <p>No product sales data available</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                  <div className="bg-orange-50 dark:bg-orange-900/30 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-orange-700 dark:text-orange-300">
                      {channelProductSales.summary.channelCount}
                    </p>
                    <p className="text-xs text-orange-600 dark:text-orange-400">Channels</p>
                  </div>
                  <div className="bg-blue-50 dark:bg-blue-900/30 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-blue-700 dark:text-blue-300">
                      {channelProductSales.summary.totalQuantity.toLocaleString()}
                    </p>
                    <p className="text-xs text-blue-600 dark:text-blue-400">Units Sold</p>
                  </div>
                  <div className="bg-green-50 dark:bg-green-900/30 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-green-700 dark:text-green-300">
                      Rp {(channelProductSales.summary.totalRevenue / 1000000).toFixed(1)}M
                    </p>
                    <p className="text-xs text-green-600 dark:text-green-400">Revenue</p>
                  </div>
                  <div className="bg-purple-50 dark:bg-purple-900/30 rounded-lg p-3 text-center">
                    <p className="text-xl font-bold text-purple-700 dark:text-purple-300">
                      {channelProductSales.summary.totalForecast?.toLocaleString() || 0}
                    </p>
                    <p className="text-xs text-purple-600 dark:text-purple-400">
                      {channelProductRange === 'd' ? 'Next Day' : channelProductRange === 'w' ? 'Next 7 Days' : 'Next 30 Days'} Forecast
                    </p>
                  </div>
                </div>

                <Accordion type="single" collapsible className="space-y-2">
                  {channelProductSales.channels.map((channel) => (
                    <AccordionItem 
                      key={channel.channel} 
                      value={channel.channel}
                      className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden"
                      data-testid={`accordion-channel-${channel.channel.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      <AccordionTrigger className="px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800/50 [&[data-state=open]]:bg-gray-50 dark:[&[data-state=open]]:bg-gray-800/50">
                        <div className="flex items-center justify-between w-full pr-4">
                          <span className="font-medium text-gray-900 dark:text-white">
                            {channel.channel}
                          </span>
                          <div className="flex items-center gap-3 text-sm">
                            <span className="text-gray-600 dark:text-gray-400">
                              {channel.totalQuantity.toLocaleString()} sold
                            </span>
                            <span className="text-purple-600 dark:text-purple-400 font-medium flex items-center gap-1">
                              <TrendingUp className="w-3 h-3" />
                              {channel.forecast.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </AccordionTrigger>
                      <AccordionContent className="px-4 pb-4">
                        <div className="space-y-2 pt-2">
                          {channel.products.map((product, index) => (
                            <div 
                              key={`${product.productId}-${index}`}
                              className="flex items-center gap-3 p-2 bg-gray-50 dark:bg-gray-800/50 rounded-lg"
                              data-testid={`product-row-${product.productId}`}
                            >
                              {product.thumbnailUrl ? (
                                <img 
                                  src={product.thumbnailUrl} 
                                  alt={product.productName}
                                  className="w-10 h-10 rounded-md object-cover"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-md bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                                  <Package className="w-5 h-5 text-gray-400" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                                  {product.productName}
                                </p>
                                <p className="text-xs text-gray-500">All sizes</p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="text-sm font-medium text-gray-900 dark:text-white">
                                  {product.quantity} sold
                                </p>
                                <p className="text-xs text-purple-600 dark:text-purple-400 flex items-center justify-end gap-1">
                                  <TrendingUp className="w-3 h-3" />
                                  {product.forecast} forecast
                                </p>
                              </div>
                            </div>
                          ))}
                          {channel.products.length === 10 && (
                            <p className="text-xs text-center text-gray-500 pt-2">
                              Showing top 10 products
                            </p>
                          )}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      <ChatAgent />
    </div>
  );
}
