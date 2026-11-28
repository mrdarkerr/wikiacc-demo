import type { z } from "zod";
import type { createProductSchema, updateProductSchema } from "../backend/src/modules/catalog/schemas.js";
import type { purchaseLinkSchema } from "../backend/src/modules/catalog/purchase-links.js";

export type ProductPurchaseLink = z.infer<typeof purchaseLinkSchema>;

export type AdminTelegramSettings = {
  enabled: boolean;
  baseUrl: string;
  destinationChatId: string | null;
  hasBotToken: boolean;
  botTokenHint: string | null;
  orderEventsEnabled: boolean;
  ticketEventsEnabled: boolean;
  paymentEventsEnabled: boolean;
  fulfillmentEventsEnabled: boolean;
  exchangeRateEventsEnabled: boolean;
  updatedAt: string | null;
};
export type UpdateAdminTelegramSettings = Partial<Omit<AdminTelegramSettings, "hasBotToken" | "botTokenHint" | "updatedAt">> & { botToken?: string };
export type AdminTelegramJob = {
  id: string;
  eventType: string;
  status: "PENDING" | "PROCESSING" | "SENT" | "FAILED";
  attempts: number;
  referenceType: string | null;
  referenceId: string | null;
  lastErrorCode: string | null;
  createdAt: string;
  sentAt: string | null;
  availableAt: string;
};
export type AdminTelegramJobs = {
  jobs: AdminTelegramJob[];
  counts: Record<string, number>;
  lastSentAt: string | null;
  lastError: { lastErrorCode: string; updatedAt: string } | null;
};

export type ApiMeta = {
  page?: number;
  perPage?: number;
  total?: number;
  totalPages?: number;
};

export type ApiResponse<T> = {
  data: T;
  meta?: ApiMeta;
};

export type SiteContent = {
  hero: {
    title: string;
    highlight: string;
    description: string;
    searchPlaceholder: string;
    popularLabel: string;
  };
  trust: {
    items: string[];
  };
  services: {
    title: string;
    emptyMessage: string;
  };
  cta: {
    title: string;
    description: string;
    buttonLabel: string;
  };
  testimonials: {
    title: string;
    ratingLabel: string;
    items: Array<{
      name: string;
      service: string;
      text: string;
    }>;
  };
  faq: {
    title: string;
    items: Array<{
      question: string;
      answer: string;
    }>;
  };
  footer: {
    brandName: string;
    description: string;
    pagesTitle: string;
    supportTitle: string;
    supportTicket: string;
    address: string;
    phone: string;
    trustTitle: string;
    copyright: string;
  };
  about: {
    title: string;
    subtitle: string;
    intro: string;
    highlights: Array<{
      title: string;
      description: string;
    }>;
    commitmentTitle: string;
    commitmentText: string;
    contactText: string;
  };
  terms: {
    title: string;
    subtitle: string;
    intro: string;
    items: Array<{
      title: string;
      description: string;
    }>;
  };
};

export type PublicSiteContent = {
  content: SiteContent;
  version: number;
  publishedAt: string | null;
};

export type AdminSiteContentState = {
  content: SiteContent;
  published: SiteContent;
  draftVersion: number;
  publishedVersion: number;
  hasUnpublishedChanges: boolean;
  updatedAt: string | null;
  publishedAt: string | null;
};

export type SaveAdminSiteContentRequest = {
  content: SiteContent;
  expectedVersion: number;
};

export type VersionedAdminSiteContentRequest = {
  expectedVersion: number;
};

export type ApiErrorResponse = {
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export type UserRole = "USER" | "ADMIN";

export type User = {
  id: string;
  email?: string | null;
  phone?: string | null;
  name: string;
  role: UserRole;
  hasPassword?: boolean;
  wallet?: { balance: number } | null;
  createdAt?: string;
  updatedAt?: string;
};

export type LoginRequest = {
  identifier: string;
  password: string;
};

export type OtpRequest =
  | {
      mode: "login";
      phone: string;
    }
  | {
      email?: string;
      mode: "register";
      name: string;
      phone: string;
    }
  | {
      mode: "checkout";
      name: string;
      phone: string;
    };

export type OtpChallenge = {
  challengeId: string;
  expiresAt: string;
  maskedPhone: string;
  retryAfterSeconds: number;
};

export type OtpVerifyRequest = {
  challengeId: string;
  code: string;
};

export type UpdateProfileRequest = {
  email?: string;
  name?: string;
};

export type SetPasswordRequest = {
  currentPassword?: string;
  password: string;
};

export type LoginResponse = {
  user: User;
};

export type ProductType = "CUSTOM_FORM" | "INSTANT_DELIVERY" | "SHAREBOX" | "SUPERIP_WALLET";
export type FieldType = "TEXT" | "EMAIL" | "PHONE" | "TEXTAREA" | "SELECT";

export type ProductField = {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  optionsJson?: string | null;
  sortOrder: number;
};

export type ProductFeature = {
  id: string;
  title: string;
  sortOrder: number;
};

export type ProductCategory = {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  isActive: boolean;
  sortOrder: number;
  _count?: {
    products?: number;
  };
};

export type DeliveryPoolSummary = {
  id: string;
  slug: string;
  title: string;
  _count?: {
    items?: number;
  };
};

export type Product = {
  superipMinAmount?: number;
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  type: ProductType;
  price: number;
  isActive: boolean;
  archivedAt?: string | null;
  sortOrder: number;
  category?: ProductCategory | null;
  deliveryPool?: DeliveryPoolSummary | null;

  // Optional only for rolling deployment compatibility; new APIs return an array.
  purchaseLinks?: ProductPurchaseLink[];
  features: ProductFeature[];
  fields: ProductField[];
  _count?: {
    orderItems?: number;
  };
};

export type PriceCurrency = "TOMAN" | "USD";
export type ProfitType = "TOMAN" | "USD" | "PERCENT";
export type ExchangeRate = {
  rateToman: number;
  source: "WALLEX" | "FALLBACK" | "DEFAULT";
  symbol: "USDTTMN";
  status: "FRESH" | "STALE" | "FALLBACK" | "DEFAULT";
  stale: boolean;
  fetchedAt: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastErrorCode: string | null;
  staleAfterSeconds: number;
};
export type PricingInput = { priceCurrency: PriceCurrency; basePrice: string; profit?: string; quantity?: number };
export type PricingQuote = {
  priceCurrency: PriceCurrency; basePrice: string; profitType: ProfitType; profitValue: string;
  baseToman: number; profitToman: number; unitPrice: number; quantity: number; totalAmount: number; totalProfit: number;
  exchangeRate: ExchangeRate;
};
export type PricingSettings = {
  id: "default"; fallbackRateToman: number; staleAfterSeconds: number; alertCooldownSeconds: number;
  createdAt?: string; updatedAt?: string;
};
export type UpdatePricingSettings = Partial<Pick<PricingSettings, "fallbackRateToman" | "staleAfterSeconds" | "alertCooldownSeconds">>;
export type ScheduledPricingJob = {
  name: string; nextRunAt: string; leaseExpiresAt: string | null;
  lastStartedAt: string | null; lastFinishedAt: string | null; lastSuccessAt: string | null;
  lastErrorCode: string | null; runCount: number; failureCount: number;
};
export type PricingStatus = { exchangeRate: ExchangeRate; jobs: ScheduledPricingJob[] };
export type AdminProduct = Product & {
  priceCurrency: PriceCurrency; basePrice: string | null; profitType: ProfitType; profitValue: string;
  shareboxCategoryId: string | null; shareboxCategoryName: string | null;
  // Active/archive responses do not contain a quote; never use legacy price as selling price.
  pricing?: PricingQuote;
};
export type AdminOrderItem = OrderItem & {
  product?: AdminProduct | null;
  priceCurrencySnapshot: PriceCurrency | null; basePriceSnapshot: string | null;
  profitTypeSnapshot: ProfitType | null; profitValueSnapshot: string | null;
  exchangeRateSnapshot: number | null; rateSourceSnapshot: ExchangeRate["source"] | null; rateFetchedAtSnapshot: string | null;
  baseTomanSnapshot: number | null; profitTomanSnapshot: number | null; totalProfitSnapshot: number | null;
};

export type OrderStatus =
  | "DRAFT"
  | "PENDING_INFO"
  | "AWAITING_ADMIN"
  | "READY"
  | "DELIVERED"
  | "CANCELLED"
  | "REFUNDED";

export type PaymentStatus = "UNPAID" | "PAID" | "REFUNDED";
export type PaymentMethod = "WALLET" | "JIBIT";
export type PaymentAttemptStatus =
  | "CREATED"
  | "PENDING"
  | "SUCCESSFUL"
  | "FAILED"
  | "EXPIRED"
  | "REVIEW_REQUIRED";

export type OrderFieldValue = {
  id: string;
  keySnapshot: string;
  labelSnapshot: string;
  value: string;
  createdAt: string;
};

export type OrderDelivery = {
  id: string;
  contentSnapshot: string;
  deliveredAt: string;
  shareboxFulfillmentId?: string | null;
  sharebox?: { licenseKey: string; expiresAt: string; validityDays: number | null };
};

export type ShareBoxFulfillmentStatus =
  | "PENDING"
  | "PROCESSING"
  | "RETRY"
  | "REVIEW_REQUIRED"
  | "DELIVERED";

export type ShareBoxFulfillment = {
  id: string;
  unitIndex: number;
  status: ShareBoxFulfillmentStatus;
  attempts: number;
  lastErrorCode: string | null;
  nextAttemptAt: string | null;
  receiptIssuedAt?: string | null;
  receiptExpiresAt?: string | null;
};

export type OrderItem = {
  id: string;
  titleSnapshot: string;
  priceSnapshot: number;
  productTypeSnapshot: ProductType;
  quantity: number;
  fieldValues: OrderFieldValue[];
  deliveries: OrderDelivery[];
  shareboxFulfillments?: ShareBoxFulfillment[];
  superipFulfillment?: { id:string;username:string;amount:number;status:string;attempts:number;lastErrorCode:string|null;receiptId:string|null;deliveredAt:string|null } | null;
};

export type Order = {
  id: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  note?: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
};

export type TicketStatus = "OPEN" | "ANSWERED" | "CLOSED";
export type TicketPriority = "LOW" | "NORMAL" | "HIGH";

export type TicketMessage = {
  id: string;
  body: string;
  isAdmin: boolean;
  createdAt: string;
  sender?: Pick<User, "id" | "name" | "role"> | null;
};

export type Ticket = {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  createdAt: string;
  updatedAt: string;
  orderId?: string | null;
  messages: TicketMessage[];
};

export type CreateTicketRequest = {
  subject: string;
  body: string;
  priority?: TicketPriority;
  orderId?: string;
};

export type CreateOrderRequest = {
  superip?: { username: string; amount: number };
  productId: string;
  quantity?: number;
  expectedUnitPrice?: number;
  paymentMethod?: PaymentMethod;
  fieldValues?: Record<string, string>;
  note?: string;
};

export type DirectPayment = {
  attemptId: string;
  reconcileAfter: string;
  provider: "JIBIT";
  redirectUrl: string;
};

export type CreateOrderResponse = {
  order: Order;
  payment?: DirectPayment;
};

export type DirectPaymentResult = {
  orderId: string;
  status: "successful" | "failed" | "pending" | "review";
};

export type Wallet = {
  id: string;
  userId: string;
  balance: number;
  createdAt: string;
  updatedAt: string;
};

export type TransactionType =
  | "ADMIN_CREDIT"
  | "ADMIN_DEBIT"
  | "ORDER_PAYMENT"
  | "ORDER_REFUND"
  | "GATEWAY_TOPUP";

export type TransactionStatus = "PENDING" | "COMPLETED" | "FAILED" | "REVERSED";

export type WalletTransaction = {
  id: string;
  userId?: string;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  referenceType?: string | null;
  referenceId?: string | null;
  note?: string | null;
  createdAt: string;
};

export type WalletSummary = {
  wallet: Wallet;
  transactions: WalletTransaction[];
};

export type AdminWalletSummary = {
  averageBalance: number;
  maxBalance: number;
  recentTransactionCount: number;
  totalBalance: number;
  totalUsers: number;
  transactionCount: number;
  usersWithBalance: number;
};

export type AdminWalletTransaction = WalletTransaction & {
  user: Pick<User, "id" | "email" | "name" | "phone">;
  createdByAdmin?: Pick<User, "id" | "email" | "name" | "role"> | null;
  createdByAdminId?: string | null;
};

export type DashboardSummary = {
  activeOrders: number;
  openTickets: number;
  walletBalance: number;
  deliveredOrders: number;
  recentOrders: Order[];
  recentTickets: Ticket[];
};

export type AdminUser = User & {
  wallet?: Wallet | null;
};

export type PaymentAttemptSummary = {
  id: string;
  provider: "JIBIT";
  status: PaymentAttemptStatus;
  clientReferenceNumber: string;
  providerPurchaseId?: string | null;
  providerAmountRial: number;
  providerStatus?: string | null;
  pspReferenceNumber?: string | null;
  pspMaskedCardNumber?: string | null;
  lastErrorCode?: string | null;
  reconcileAfter: string;
  verifiedAt?: string | null;
  failedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminOrder = Omit<Order, "items"> & {
  adminNote?: string | null;
  paymentAttempts: PaymentAttemptSummary[];
  user?: Pick<User, "id" | "email" | "name" | "phone"> | null;
  items: AdminOrderItem[];
};

export type DeliveryItemStatus =
  | "AVAILABLE"
  | "RESERVED"
  | "DELIVERED"
  | "DISABLED";

export type AdminDeliveryPool = {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    items?: number;
    products?: number;
  };
};

export type AdminDeliveryItem = {
  id: string;
  poolId: string;
  content: string;
  status: DeliveryItemStatus;
  deliveredToOrderItemId?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminSmsSender = {
  id: string;
  label: string;
  lineNumber: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminSmsSettings = {
  adminNotificationsEnabled: boolean;
  adminPhone?: string | null;
  adminTicketActivityPatternCode?: string | null;
  apiKeyHint?: string | null;
  authPatternCode?: string | null;
  defaultSenderId?: string | null;
  hasApiKey: boolean;
  orderCompletedPatternCode?: string | null;
  orderCreatedPatternCode?: string | null;
  provider: "IRANPAYAMAK";
  senders: AdminSmsSender[];
  ticketAnsweredPatternCode?: string | null;
  ticketCreatedPatternCode?: string | null;
  updatedAt: string;
  userNotificationsEnabled: boolean;
};

export type AdminShareBoxSettings = {
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  baseUrl: string;
  updatedAt: string | null;
};

export type ShareBoxCategory = {
  id: string;
  name: string;
  description: string | null;
  validity_days: number;
};

export type AdminTicketMessage = TicketMessage & {
  sender?: Pick<User, "id" | "name" | "role"> | null;
};

export type AdminTicket = Omit<Ticket, "messages"> & {
  user?: Pick<User, "id" | "email" | "name"> | null;
  order?: Pick<Order, "id" | "status" | "totalAmount"> | null;
  messages: AdminTicketMessage[];
};

export type CreateAdminCategoryRequest = {
  slug: string;
  title: string;
  description?: string;
  isActive?: boolean;
  sortOrder?: number;
};

export type UpdateAdminCategoryRequest = Partial<CreateAdminCategoryRequest>;

export type CreateAdminProductFieldRequest = {
  key: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  optionsJson?: string;
  sortOrder?: number;
};

export type CreateAdminProductFeatureRequest = {
  title: string;
  sortOrder?: number;
};

// Request types are inferred from the backend runtime contract (no duplicate DTO).
export type CreateAdminProductRequest = z.input<typeof createProductSchema>;
export type UpdateAdminProductRequest = z.input<typeof updateProductSchema>;

export type SetAdminProductActiveRequest = {
  isActive: boolean;
};

export type CreateAdminDeliveryPoolRequest = {
  slug: string;
  title: string;
  description?: string;
};

export type AddAdminDeliveryItemsRequest = {
  content?: string;
  items?: string[];
};

export type CreateAdminSmsSenderRequest = {
  label: string;
  lineNumber: string;
};

export type UpdateAdminSmsSettingsRequest = {
  adminNotificationsEnabled?: boolean;
  adminPhone?: string | null;
  adminTicketActivityPatternCode?: string;
  apiKey?: string;
  authPatternCode?: string;
  defaultSenderId?: string;
  orderCompletedPatternCode?: string;
  orderCreatedPatternCode?: string;
  removeApiKey?: boolean;
  ticketAnsweredPatternCode?: string;
  ticketCreatedPatternCode?: string;
  userNotificationsEnabled?: boolean;
};

export type UpdateAdminShareBoxSettingsRequest = {
  enabled?: boolean;
  apiKey?: string;
};

export type AdminWalletAdjustmentRequest = {
  amount: number;
  note?: string;
};

export type UpdateAdminOrderStatusRequest = {
  adminNote?: string | null;
  status: OrderStatus;
  note?: string;
};

export type RefundAdminOrderRequest = {
  note?: string;
};

export type CreateAdminTicketMessageRequest = {
  body: string;
};

export type UpdateAdminTicketStatusRequest = {
  status: TicketStatus;
};
