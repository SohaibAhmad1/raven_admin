export type UserRole = "user" | "rider" | "admin";

export type AdminSubRole =
  | "super_admin"
  | "ops_admin"
  | "support_admin"
  | "finance_admin";

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type User = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  address: string | null;
  role: UserRole;
  admin_sub_role?: AdminSubRole | null;
  mfa_enabled?: boolean;
  permissions?: string[];
  risk_flags?: string[];
  risk_notes?: string | null;
  is_active: boolean;
  email_verified: boolean;
  created_at?: string;
  updated_at?: string;
};

export type RiderProfile = {
  id: string;
  user_id: string;
  vehicle_type_id: string | null;
  vehicle_type: string | null;
  is_verified: boolean;
  verification_status?: "pending" | "verified" | "rejected" | "resubmit_required";
  rejection_reason?: string | null;
  rejected_documents?: string[];
  driver_license_expires_at?: string | null;
  insurance_expires_at?: string | null;
  driver_license_days_left?: number | null;
  insurance_days_left?: number | null;
  expiry_status?: "valid" | "expiring_soon" | "expired" | "unknown";
  is_online: boolean;
  is_profile_complete: boolean;
  rating: number;
  total_deliveries: number;
  license_number: string | null;
  vehicle_registration: string | null;
  vehicle_plate_number?: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  emergency_contact: string | null;
  driver_license_front_url: string | null;
  driver_license_back_url: string | null;
  vehicle_registration_url: string | null;
  insurance_card_url: string | null;
  selfie_url: string | null;
  verified_at?: string | null;
  admin_notes?: string | null;
  created_at?: string;
  updated_at?: string;
  user: User | null;
};

export type PricingUpdaterSummary = {
  id: string;
  name: string | null;
  email: string;
};

export type Pricing = {
  id: string;
  vehicle_type_id?: string;
  base_fare: number;
  per_km_rate: number;
  vehicle_multiplier: number;
  surge_active: boolean;
  surge_multiplier: number;
  min_fare: number;
  max_fare: number | null;
  updated_at: string;
  updated_by?: string | null;
  vehicle_type: string | null;
  updater?: PricingUpdaterSummary | null;
};

export type PricingHistoryEntry = {
  id: string;
  pricing_config_id: string;
  vehicle_type_id?: string | null;
  version: number;
  previous_values: Record<string, unknown> | null;
  new_values: Record<string, unknown>;
  diff: Record<string, { before: unknown; after: unknown }>;
  effective_from: string;
  changed_by?: string | null;
  reason?: string | null;
  created_at: string;
  changer?: PricingUpdaterSummary | null;
};

export type OrderStatus =
  | "pending"
  | "accepted"
  | "arrived_at_pickup"
  | "picked_up"
  | "in_transit"
  | "arrived_at_dropoff"
  | "delivered"
  | "cancelled"
  | "failed"
  | "returned"
  | "expired";

export type OrderActorSummary = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
};

export type OrderOfferSummary = {
  id: string;
  order_id: string;
  order_type: "courier" | "freight";
  rider_id: string;
  offered_fare: number;
  eta_minutes: number | null;
  message: string | null;
  status: string;
  created_at: string;
  rider: OrderActorSummary | null;
};

export type OrderEventEntry = {
  id: string;
  order_id: string;
  order_type: "courier" | "freight";
  from_status: string | null;
  to_status: string;
  actor_id: string | null;
  actor_role: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
};

export type OrderEvent = OrderEventEntry & {
  actor?: {
    id: string;
    name: string | null;
    email: string | null;
    role: string | null;
  } | null;
};

export type OrderEventsPagination = PaginationMeta;

export type OrderEventsResponse = {
  events: OrderEvent[];
  pagination: PaginationMeta;
};

export type DeliveryProofRecord = {
  id: string;
  order_id: string;
  order_type: string;
  proof_stage?: string;
  proof_type?: string;
  photo_url?: string | null;
  signed_photo_url?: string | null;
  signature_data?: string | null;
  recipient_name?: string | null;
  notes?: string | null;
  created_at: string;
};

export type OrderQuoteRecord = {
  id: string;
  distance_km?: number | null;
  duration_seconds?: number | null;
  service_area?: string | null;
  recommended_fare?: number | null;
  recommended_fare_pence?: number | null;
  min_allowed_fare?: number | null;
  min_allowed_fare_pence?: number | null;
  line_items?: Array<{ code: string; label: string; amount_gbp: number; amount_pence: number }>;
  breakdown?: Record<string, unknown>;
  expires_at?: string | null;
};

export type DeliveryImpactPreview = {
  action: "cancel" | "reassign" | "return";
  order_id: string;
  order_type: "courier" | "freight";
  current_status: string;
  next_status: string;
  allowed: boolean;
  financial_impact: {
    charged_gbp: number;
    already_refunded_gbp: number;
    estimated_refund_gbp: number;
    cancellation_fee_gbp: number;
    courier_payout_impact: string;
  };
  warnings: string[];
};

export type AdminDelivery = {
  id: string;
  order_type: "courier" | "freight";
  user_id: string;
  rider_id: string | null;
  vehicle_type_id: string | null;
  vehicle_type: string | null;
  pickup_location: string;
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  dropoff_location: string;
  dropoff_latitude: number | null;
  dropoff_longitude: number | null;
  sender_phone: string;
  recipient_phone: string;
  total_fare: number;
  recommended_fare?: number | null;
  recipient_pays: boolean;
  status: OrderStatus;
  version?: number;
  is_stale?: boolean;
  stale_reason?: string | null;
  // Courier-specific fields
  delivery_point?: string;
  package_size?: string;
  package_category?: string;
  comments?: string | null;
  confirmation_code?: string;
  // Freight-specific fields
  pickup_time?: string;
  cargo_description?: string;
  cargo_image_url?: string | null;
  // Timestamps
  created_at: string;
  updated_at?: string;
  picked_up_at?: string | null;
  delivered_at?: string | null;
  // Proof of delivery & ratings
  delivery_proof_type?: string | null;
  delivery_proof_url?: string | null;
  delivery_recipient_name?: string | null;
  delivery_notes?: string | null;
  customer_rating?: number | null;
  customer_feedback?: string | null;
  customer_tip_pence?: number | null;
  failure_reason?: string | null;
  failure_notes?: string | null;
  // Joined actors
  customer: OrderActorSummary | null;
  rider: OrderActorSummary | null;
  // Detail enrichments (AD-021)
  quote?: OrderQuoteRecord | null;
  proofs?: DeliveryProofRecord[];
  offers?: OrderOfferSummary[];
  events?: OrderEventEntry[];
  ledger_entries?: FinanceTransaction[];
  support_cases?: SupportCase[];
  notifications?: NotificationLog[];
};

export type AdminDashboardStats = {
  totalUsers: number;
  activeUsers: number;
  totalRiders: number;
  verifiedRiders: number;
  pendingRiders: number;
  onlineRiders: number;
  totalDeliveries: number;
  pendingDeliveries: number;
  activeDeliveries: number;
  completedDeliveries: number;
  cancelledDeliveries: number;
  staleDeliveries?: number;
  openSupportCases?: number;
  criticalSafetyCases?: number;
  totalRevenue: number;
  pricingEntries: number;
  activeSurgeEntries: number;
  recentDeliveries: AdminDelivery[];
};

export type FinanceSummary = {
  currency: string;
  gross_volume_gbp: number;
  platform_fee_revenue_gbp: number;
  courier_earnings_gbp: number;
  refunded_gbp: number;
  payouts_completed_gbp: number;
  pending_payouts_gbp: number;
  commission_rate_percent: number;
  total_entries: number;
  pending_approvals_count?: number;
  dual_approval_refund_threshold_gbp?: number;
};

export type FinanceTransaction = {
  id: string;
  order_id: string | null;
  order_type: string | null;
  entry_type: "charge" | "platform_fee" | "courier_earning" | "payout" | "refund" | "tip" | "adjustment" | "dispute";
  amount_pence: number;
  currency: string;
  status: "pending" | "succeeded" | "failed" | "refunded";
  description: string | null;
  created_at: string;
  stripe_payment_intent_id?: string | null;
  profiles?: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
};

export type CourierFinanceRow = {
  rider_profile_id: string;
  user_id: string;
  name: string;
  email: string;
  phone: string;
  is_verified: boolean;
  is_online: boolean;
  is_active: boolean;
  stripe_account_id: string | null;
  stripe_onboarding_complete: boolean;
  delivery_earnings_gbp: number;
  tips_gbp: number;
  pending_earnings_gbp: number;
  total_paid_gbp: number;
  available_balance_gbp: number;
  failed_payouts_count: number;
  last_payout_at: string | null;
};

export type FinanceApproval = {
  id: string;
  action_type: "refund" | "commission_rate" | "adjustment";
  payload: Record<string, unknown>;
  amount_pence: number;
  reason: string;
  requested_by: string;
  requested_by_role: string | null;
  status: "pending" | "approved" | "rejected" | "executed" | "failed";
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  executed_result: Record<string, unknown> | null;
  created_at: string;
  requester?: { id: string; name: string | null; email: string | null; admin_sub_role?: string | null } | null;
  reviewer?: { id: string; name: string | null; email: string | null; admin_sub_role?: string | null } | null;
};

export type SupportCase = {
  id: string;
  user_id: string;
  user_role: string;
  order_id: string | null;
  order_type: "courier" | "freight" | null;
  category:
    | "delivery_issue"
    | "payment_refund"
    | "damaged_lost"
    | "safety_999"
    | "rider_breakdown"
    | "account"
    | "other";
  severity: "low" | "normal" | "high" | "critical";
  subject: string;
  description: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  assigned_to?: string | null;
  resolution_notes?: string | null;
  resolved_at?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at?: string;
  reporter?: { id: string; name: string | null; email: string | null; phone: string | null; role: string } | null;
  assignee?: { id: string; name: string | null; email: string | null } | null;
};

export type AdminAuditLog = {
  id: string;
  actor_id: string | null;
  actor_email: string | null;
  actor_sub_role: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  severity: "info" | "warning" | "critical";
  reason: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
};

export type NotificationTemplate = {
  key: string;
  name: string;
  channel: "push" | "email" | "in_app";
  title_template: string;
  body_template: string;
  is_active: boolean;
  updated_by?: string | null;
  updated_at?: string;
};

export type NotificationLog = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  channel: string;
  status: string;
  data?: Record<string, unknown>;
  created_at: string;
  recipient?: { id: string; name: string | null; email: string | null; role: string } | null;
};

export type SystemSettings = {
  service_areas: Array<{
    code: string;
    name: string;
    active: boolean;
    postcodes: string[];
  }>;
  operating_hours: {
    timezone: string;
    [day: string]:
      | string
      | { open: string; close: string; enabled: boolean };
  };
  vehicle_limits: {
    bicycle_max_weight_kg: number;
    motorcycle_max_weight_kg: number;
    car_max_weight_kg: number;
    van_max_weight_kg: number;
    truck_max_weight_kg: number;
    max_active_orders_per_rider: number;
    offer_expiry_minutes: number;
  };
  feature_flags: {
    freight_enabled: boolean;
    pharmacy_delivery_enabled: boolean;
    recipient_pays_enabled: boolean;
    instant_payouts_enabled: boolean;
    auto_surge_enabled: boolean;
    require_delivery_signature_over_gbp: number;
  };
};

export type AnalyticsReport = {
  range: string;
  kpis: {
    total_deliveries: number;
    completed_deliveries: number;
    cancelled_deliveries: number;
    completion_rate_percent: number;
    cancellation_rate_percent: number;
    gross_revenue_gbp: number;
    avg_order_value_gbp: number;
    new_users_in_range: number;
    verified_riders: number;
    online_riders: number;
    open_support_cases: number;
    critical_safety_cases: number;
  };
  daily_series: Array<{
    date: string;
    deliveries: number;
    completed: number;
    cancelled: number;
    revenue_gbp: number;
  }>;
  status_breakdown: Array<{ status: string; count: number }>;
  vehicle_breakdown: Array<{ vehicle: string; count: number }>;
  top_corridors: Array<{ corridor: string; count: number }>;
};
