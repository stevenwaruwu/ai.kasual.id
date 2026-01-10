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
  List
} from "lucide-react";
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
  const [movementSearchQuery, setMovementSearchQuery] = useState('');
  const [movementDateFilter, setMovementDateFilter] = useState<Date | null>(null);
  const [showMovementDatePicker, setShowMovementDatePicker] = useState(false);
  const [movementViewMode, setMovementViewMode] = useState<'card' | 'list'>('card');
  const [wipSearchQuery, setWipSearchQuery] = useState('');
  const [selectedWipProcess, setSelectedWipProcess] = useState<WipProcess | 'all'>('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'pending' | 'processing' | 'completed'>('all');
  const [orderAvailabilityFilter, setOrderAvailabilityFilter] = useState<'all' | 'stock_ready' | 'no_stock'>('all');
  const [orderChannelFilter, setOrderChannelFilter] = useState<string>('all');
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
    
    wipData.items.forEach((item, index) => {
      const process = item.process || processes[index % 5];
      stats[process] += item.quantity;
    });
    
    return stats;
  }, [wipData]);

  const wipItemsWithProcess = useMemo(() => {
    if (!wipData?.items) return [];
    const processes: WipProcess[] = ['cutting', 'sewing', 'finishing', 'done'];
    return wipData.items.map((item, index) => ({
      ...item,
      process: item.process || processes[index % 4]
    }));
  }, [wipData]);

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
              placeholder="Search materials or SKUs..."
              value={filters.search}
              onChange={(e) => setFilters(prev => ({ ...prev, search: e.target.value }))}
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

      {/* AI Prediction Baseline - Main Card */}
      <Card className="p-4" data-testid="card-ai-baseline">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-purple-100 dark:bg-purple-900/30 rounded-lg">
            <Activity className="w-5 h-5 text-purple-600 dark:text-purple-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">AI Prediction Baseline</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Based on inbound/outbound patterns</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3">
            <p className="text-gray-500 dark:text-gray-400 mb-1">Daily Consumption Rate</p>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stockMovementStats?.avgDailyOutbound?.toFixed(1) || 0} units/day
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3">
            <p className="text-gray-500 dark:text-gray-400 mb-1">Daily Replenishment Rate</p>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stockMovementStats?.avgDailyInbound?.toFixed(1) || 0} units/day
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3">
            <p className="text-gray-500 dark:text-gray-400 mb-1">Stock Velocity</p>
            <p className="text-lg font-bold text-gray-900 dark:text-white">
              {stockMovementStats?.avgDailyInbound && stockMovementStats?.avgDailyOutbound 
                ? ((stockMovementStats.avgDailyInbound / (stockMovementStats.avgDailyOutbound || 1)) * 100).toFixed(0)
                : 0}%
            </p>
          </div>
          <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3">
            <p className="text-gray-500 dark:text-gray-400 mb-1">Trend Direction</p>
            <p className={`text-lg font-bold ${
              stockMovementStats?.netChange && stockMovementStats.netChange > 0 
                ? 'text-green-600 dark:text-green-400' 
                : stockMovementStats?.netChange && stockMovementStats.netChange < 0 
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-gray-600 dark:text-gray-400'
            }`}>
              {stockMovementStats?.netChange && stockMovementStats.netChange > 0 
                ? 'Growing' 
                : stockMovementStats?.netChange && stockMovementStats.netChange < 0 
                  ? 'Declining'
                  : 'Stable'}
            </p>
          </div>
        </div>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid w-full grid-cols-5">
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
          <TabsTrigger value="movements" data-testid="tab-movements" className="flex items-center justify-center gap-1.5 px-2">
            <ArrowUpDown className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline text-xs">Movements</span>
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
          {/* WIP Inventory - Full Width */}
          <Card className="p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 bg-orange-100 dark:bg-orange-900/30 rounded-lg">
                <Clock className="w-5 h-5 text-orange-600 dark:text-orange-400" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-white">WIP (In Production)</h3>
                <p className="text-xs text-gray-500">
                  {wipData?.summary.totalItems || 0} items | {wipData?.summary.totalQuantity || 0} units
                </p>
              </div>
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
              <div className="space-y-2 max-h-[350px] overflow-y-auto">
                {wipItemsWithProcess
                  .filter(item => {
                    if (selectedWipProcess !== 'all' && item.process !== selectedWipProcess) return false;
                    if (!wipSearchQuery) return true;
                    const query = wipSearchQuery.toLowerCase();
                    return item.productName.toLowerCase().includes(query) || 
                           item.sku.toLowerCase().includes(query);
                  })
                  .map((item) => {
                    const processColors: Record<WipProcess, string> = {
                      planning: 'bg-slate-100 text-slate-700 dark:bg-slate-900/30 dark:text-slate-400',
                      cutting: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
                      sewing: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
                      finishing: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
                      done: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
                    };
                    return (
                      <div 
                        key={item.id}
                        className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg flex items-center gap-3"
                      >
                        {item.thumbnailUrl ? (
                          <img src={item.thumbnailUrl} alt={item.productName} className="w-10 h-10 rounded object-cover" />
                        ) : (
                          <div className="w-10 h-10 rounded bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                            <Package className="w-5 h-5 text-gray-400" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-900 dark:text-white text-sm truncate">{item.productName}</p>
                          <div className="flex items-center gap-2">
                            <p className="text-xs text-gray-500">{item.sku} | {item.size}</p>
                            <span className={`text-xs px-1.5 py-0.5 rounded capitalize ${processColors[item.process]}`}>
                              {item.process}
                            </span>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-orange-600">{item.quantity}</p>
                          {item.batchNumber && (
                            <p className="text-xs text-gray-400">#{item.batchNumber}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                {wipItemsWithProcess.filter(item => {
                  if (selectedWipProcess !== 'all' && item.process !== selectedWipProcess) return false;
                  if (!wipSearchQuery) return true;
                  const query = wipSearchQuery.toLowerCase();
                  return item.productName.toLowerCase().includes(query) || 
                         item.sku.toLowerCase().includes(query);
                }).length === 0 && (
                  <div className="p-4 text-center text-gray-500 text-sm">
                    No items match your filters
                  </div>
                )}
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

        <TabsContent value="movements" className="space-y-4 mt-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4" data-testid="card-total-inbound">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg">
                  <ArrowDownToLine className="w-5 h-5 text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Total Inbound</p>
                  <p className="text-xl font-bold text-green-600 dark:text-green-400">
                    {stockMovementStats?.totalInbound || 0}
                  </p>
                </div>
              </div>
            </Card>
            
            <Card className="p-4" data-testid="card-total-outbound">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-red-100 dark:bg-red-900/30 rounded-lg">
                  <ArrowUpFromLine className="w-5 h-5 text-red-600 dark:text-red-400" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Total Outbound</p>
                  <p className="text-xl font-bold text-red-600 dark:text-red-400">
                    {stockMovementStats?.totalOutbound || 0}
                  </p>
                </div>
              </div>
            </Card>
            
            <Card className="p-4" data-testid="card-avg-daily-inbound">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                  <TrendingUp className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Avg Daily In</p>
                  <p className="text-xl font-bold text-blue-600 dark:text-blue-400">
                    {stockMovementStats?.avgDailyInbound?.toFixed(1) || 0}
                  </p>
                </div>
              </div>
            </Card>
            
            <Card className="p-4" data-testid="card-avg-daily-outbound">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/30 rounded-lg">
                  <TrendingDown className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Avg Daily Out</p>
                  <p className="text-xl font-bold text-orange-600 dark:text-orange-400">
                    {stockMovementStats?.avgDailyOutbound?.toFixed(1) || 0}
                  </p>
                </div>
              </div>
            </Card>
          </div>

          <Card className="p-4" data-testid="card-net-change">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900 dark:text-white">Net Stock Change</h3>
              <Badge variant={stockMovementStats?.netChange != null && stockMovementStats.netChange >= 0 ? "default" : "destructive"}>
                {stockMovementStats?.netChange != null && stockMovementStats.netChange >= 0 ? '+' : ''}{stockMovementStats?.netChange ?? 0}
              </Badge>
            </div>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Based on {stockMovementStats?.daysAnalyzed || 0} days of data
            </p>
          </Card>

          <Card className="p-4" data-testid="card-daily-movement-chart">
            <h3 className="font-semibold text-gray-900 dark:text-white mb-4">Daily Stock Movement</h3>
            {movementStatsLoading ? (
              <div className="h-48 flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : stockMovementStats?.dailyMovements && stockMovementStats.dailyMovements.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center gap-4 text-sm mb-4">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 bg-green-500 rounded" />
                    <span className="text-gray-600 dark:text-gray-400">Inbound</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 bg-red-500 rounded" />
                    <span className="text-gray-600 dark:text-gray-400">Outbound</span>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <div className="flex gap-1 min-w-max">
                    {stockMovementStats.dailyMovements.slice(-30).map((day, idx) => {
                      const maxValue = Math.max(
                        ...stockMovementStats.dailyMovements.map(d => Math.max(d.totalInbound, d.totalOutbound))
                      ) || 1;
                      const inboundHeight = (day.totalInbound / maxValue) * 100;
                      const outboundHeight = (day.totalOutbound / maxValue) * 100;
                      
                      return (
                        <div key={idx} className="flex flex-col items-center gap-1 w-8" title={`${day.date}: In: ${day.totalInbound}, Out: ${day.totalOutbound}`}>
                          <div className="flex gap-0.5 h-24 items-end">
                            <div 
                              className="w-3 bg-green-500 rounded-t"
                              style={{ height: `${Math.max(inboundHeight, 2)}%` }}
                            />
                            <div 
                              className="w-3 bg-red-500 rounded-t"
                              style={{ height: `${Math.max(outboundHeight, 2)}%` }}
                            />
                          </div>
                          <span className="text-[10px] text-gray-400 rotate-45 origin-left whitespace-nowrap">
                            {day.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-48 flex items-center justify-center text-gray-500">
                <p>No movement data available</p>
              </div>
            )}
          </Card>

          <Card className="p-4" data-testid="card-product-movements">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-indigo-100 dark:bg-indigo-900/30 rounded-lg">
                  <Package className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Product Movement Details</h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Inbound (replenishment) vs Outbound (orders)</p>
                </div>
              </div>
            </div>

            {/* Search, Date Filter, and View Toggle */}
            <div className="flex flex-wrap items-center gap-2 mb-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  type="text"
                  placeholder="Search product or SKU..."
                  value={movementSearchQuery}
                  onChange={(e) => setMovementSearchQuery(e.target.value)}
                  className="pl-9 h-9"
                />
              </div>
              <Popover open={showMovementDatePicker} onOpenChange={setShowMovementDatePicker}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className={`h-9 ${movementDateFilter ? 'border-blue-500 text-blue-600' : ''}`}
                  >
                    <Calendar className="w-4 h-4 mr-1.5" />
                    {movementDateFilter ? format(movementDateFilter, 'MMM d, yyyy') : 'Date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-3" align="end">
                  <div className="space-y-2">
                    <p className="text-xs text-gray-500">View movements as of date</p>
                    <Input
                      type="date"
                      value={movementDateFilter ? format(movementDateFilter, 'yyyy-MM-dd') : ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          setMovementDateFilter(new Date(e.target.value));
                          setShowMovementDatePicker(false);
                        }
                      }}
                      className="w-full"
                    />
                    {movementDateFilter && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="w-full text-xs text-gray-500"
                        onClick={() => {
                          setMovementDateFilter(null);
                          setShowMovementDatePicker(false);
                        }}
                      >
                        <X className="w-3 h-3 mr-1" />
                        Clear date
                      </Button>
                    )}
                  </div>
                </PopoverContent>
              </Popover>
              {(movementSearchQuery || movementDateFilter) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs text-gray-500"
                  onClick={() => {
                    setMovementSearchQuery('');
                    setMovementDateFilter(null);
                  }}
                >
                  <X className="w-3 h-3 mr-1" />
                  Clear
                </Button>
              )}
              <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                <button
                  onClick={() => setMovementViewMode('card')}
                  className={`px-2.5 py-1.5 transition-colors ${
                    movementViewMode === 'card'
                      ? 'bg-indigo-500 text-white'
                      : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                  title="Card view"
                >
                  <LayoutGrid className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setMovementViewMode('list')}
                  className={`px-2.5 py-1.5 transition-colors ${
                    movementViewMode === 'list'
                      ? 'bg-indigo-500 text-white'
                      : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                  title="List view"
                >
                  <List className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Date filter indicator */}
            {movementDateFilter && (
              <div className="flex items-center gap-2 text-sm text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 px-3 py-2 rounded-lg mb-4">
                <Calendar className="w-4 h-4" />
                <span>Showing movements as of {format(movementDateFilter, 'MMMM d, yyyy')}</span>
              </div>
            )}

            {productMovementLoading ? (
              <div className="h-48 flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : productMovementStats.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-gray-500">
                <p>No product movement data available</p>
              </div>
            ) : (
              <div className="space-y-4">
                {(() => {
                  const filteredProducts = productMovementStats.filter((product) => {
                    if (!movementSearchQuery) return true;
                    const query = movementSearchQuery.toLowerCase();
                    return product.productName.toLowerCase().includes(query) ||
                           product.sizes.some(s => s.sku?.toLowerCase().includes(query));
                  });

                  if (filteredProducts.length === 0) {
                    return (
                      <div className="text-center py-8 text-gray-500">
                        No products match your search
                      </div>
                    );
                  }

                  return filteredProducts.map((product) => {
                    // Card View
                    if (movementViewMode === 'card') {
                      return (
                        <div 
                          key={product.productId}
                          className="p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg"
                          data-testid={`product-movement-${product.productId}`}
                        >
                          <div className="flex items-start gap-4 mb-4">
                            <div className="shrink-0">
                              {product.thumbnailUrl ? (
                                <img 
                                  src={product.thumbnailUrl} 
                                  alt={product.productName}
                                  className="w-14 h-14 rounded-lg object-cover"
                                />
                              ) : (
                                <div className="w-14 h-14 rounded-lg bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
                                  <Package className="w-7 h-7 text-gray-400" />
                                </div>
                              )}
                            </div>

                            <div className="flex-1">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <h4 className="font-semibold text-gray-900 dark:text-white text-lg">
                                  {product.productName}
                                </h4>
                                {product.priority === 'high' && (
                                  <Badge variant="destructive" className="shrink-0">
                                    <AlertTriangle className="w-3 h-3 mr-1" />
                                    High Demand
                                  </Badge>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-4 text-sm">
                                <span className="text-green-600 dark:text-green-400 font-medium">
                                  <ArrowDownToLine className="w-4 h-4 inline mr-1" />
                                  {product.totalInbound} Total In
                                </span>
                                <span className="text-red-600 dark:text-red-400 font-medium">
                                  <ArrowUpFromLine className="w-4 h-4 inline mr-1" />
                                  {product.totalOutbound} Total Out
                                </span>
                                <Badge variant={product.netChange >= 0 ? "default" : "destructive"}>
                                  Net: {product.netChange >= 0 ? '+' : ''}{product.netChange}
                                </Badge>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-5 gap-2">
                            {['S', 'M', 'L', 'XL', 'XXL'].map((size) => {
                              const sizeData = product.sizes.find(s => s.size === size);
                              return (
                                <div 
                                  key={size}
                                  className={`rounded-lg p-2 text-center ${
                                    sizeData ? 'bg-white dark:bg-gray-700' : 'bg-gray-100/50 dark:bg-gray-900/30'
                                  }`}
                                  data-testid={`movement-size-${product.productId}-${size}`}
                                >
                                  <p className="text-xs font-bold text-gray-700 dark:text-gray-300 mb-1">{size}</p>
                                  {sizeData ? (
                                    <>
                                      <div className="flex justify-center items-center gap-1 text-green-600 dark:text-green-400 text-xs">
                                        <ArrowDownToLine className="w-3 h-3" />
                                        <span className="font-semibold">{sizeData.inbound}</span>
                                      </div>
                                      <div className="flex justify-center items-center gap-1 text-red-600 dark:text-red-400 text-xs">
                                        <ArrowUpFromLine className="w-3 h-3" />
                                        <span className="font-semibold">{sizeData.outbound}</span>
                                      </div>
                                      <p className={`text-xs font-medium mt-1 ${
                                        sizeData.netChange > 0 ? 'text-green-600' : 
                                        sizeData.netChange < 0 ? 'text-red-600' : 
                                        'text-gray-500'
                                      }`}>
                                        {sizeData.netChange >= 0 ? '+' : ''}{sizeData.netChange}
                                      </p>
                                    </>
                                  ) : (
                                    <p className="text-gray-400 dark:text-gray-600 text-xs">-</p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    // List View
                    return (
                      <div 
                        key={product.productId}
                        className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        data-testid={`product-movement-${product.productId}`}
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
                            {product.priority === 'high' && (
                              <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-green-600">+{product.totalInbound}</span>
                            <span className="text-red-600">-{product.totalOutbound}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {['S', 'M', 'L', 'XL', 'XXL'].map((size) => {
                            const sizeData = product.sizes.find(s => s.size === size);
                            return (
                              <div 
                                key={size}
                                className={`w-10 h-10 rounded text-center flex flex-col items-center justify-center ${
                                  sizeData ? 'bg-white dark:bg-gray-700' : 'bg-gray-200/50 dark:bg-gray-900/30'
                                }`}
                              >
                                <span className="text-[10px] text-gray-500 dark:text-gray-400">{size}</span>
                                {sizeData ? (
                                  <span className={`text-xs font-bold ${
                                    sizeData.netChange > 0 ? 'text-green-600' : 
                                    sizeData.netChange < 0 ? 'text-red-600' : 
                                    'text-gray-600 dark:text-gray-300'
                                  }`}>
                                    {sizeData.netChange >= 0 ? '+' : ''}{sizeData.netChange}
                                  </span>
                                ) : (
                                  <span className="text-gray-300 dark:text-gray-600 text-xs">-</span>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <Badge 
                          variant={product.netChange >= 0 ? "default" : "destructive"} 
                          className="shrink-0"
                        >
                          {product.netChange >= 0 ? '+' : ''}{product.netChange}
                        </Badge>
                      </div>
                    );
                  });
                })()}
              </div>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="trends" className="space-y-4 mt-4">
          <Card className="p-4" data-testid="card-top-product-sales">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg">
                  <BarChart3 className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <h3 className="font-semibold text-gray-900 dark:text-white">Top 10 Products by Demand</h3>
                  <p className="text-xs text-gray-500">
                    {topProductRange === 'd' ? 'Last 24 hours' : topProductRange === 'w' ? 'Last 7 days' : 'Last 30 days'} - All channels combined
                  </p>
                </div>
              </div>
              <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
                {(['d', 'w', 'm'] as const).map((range) => (
                  <button
                    key={range}
                    onClick={() => setTopProductRange(range)}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                      topProductRange === range
                        ? 'bg-blue-500 text-white'
                        : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                    }`}
                    data-testid={`filter-top-range-${range}`}
                  >
                    {range === 'd' ? 'D' : range === 'w' ? 'W' : 'M'}
                  </button>
                ))}
              </div>
            </div>

            {topProductSalesLoading ? (
              <div className="h-48 flex items-center justify-center">
                <RefreshCw className="w-6 h-6 animate-spin text-gray-400" />
              </div>
            ) : !topProductSales?.products.length ? (
              <div className="h-48 flex items-center justify-center text-gray-500">
                <p>No product sales data available</p>
              </div>
            ) : (
              <div className="space-y-2">
                {topProductSales.products.map((product, index) => (
                  <div 
                    key={product.productId}
                    className="flex items-center gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg"
                    data-testid={`top-product-row-${product.productId}`}
                  >
                    <div className="w-6 h-6 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center text-xs font-bold text-blue-600 dark:text-blue-400">
                      {index + 1}
                    </div>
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
                      <p className="text-xs text-gray-500">All sizes & channels</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-gray-900 dark:text-white">
                        {product.quantity.toLocaleString()} sold
                      </p>
                      <p className="text-xs text-purple-600 dark:text-purple-400 flex items-center justify-end gap-1">
                        <TrendingUp className="w-3 h-3" />
                        {product.forecast.toLocaleString()} forecast
                      </p>
                    </div>
                  </div>
                ))}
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
