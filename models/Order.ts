import {
  Schema,
  model,
  models,
  type InferSchemaType,
  type Model,
} from "mongoose";

const embroiderySchema = new Schema(
  {
    enabled: {
      type: Boolean,
      default: false,
    },

    mode: {
      type: String,
      enum: ["bundle", "top", "bottom"],
      default: "top",
    },

    placement: {
      type: String,
      enum: [
        "top",
        "bottom",
        "left-chest",
        "right-chest",
        "left-sleeve",
        "right-sleeve",
        "other",
      ],
      default: "top",
    },

    line1: {
      type: String,
      default: "",
      trim: true,
      maxlength: 22,
    },

    line2: {
      type: String,
      default: "",
      trim: true,
      maxlength: 22,
    },

    font: {
      type: String,
      enum: ["block", "script"],
      default: "block",
    },

    textColor: {
      type: String,
      enum: ["white", "black", "gold", "grey", "lime", "pink"],
      default: "white",
    },

    addBottomName: {
      type: Boolean,
      default: false,
    },

    selectedIconId: {
      type: String,
      default: "",
      trim: true,
    },

    selectedIconLabel: {
      type: String,
      default: "",
      trim: true,
    },

    selectedIconSymbol: {
      type: String,
      default: "",
      trim: true,
    },

    fileName: {
      type: String,
      default: "",
      trim: true,
    },

    fileUrl: {
      type: String,
      default: "",
      trim: true,
    },

    publicId: {
      type: String,
      default: "",
      trim: true,
    },

    basePrice: {
      type: Number,
      default: 0,
      min: 0,
    },

    logoPrice: {
      type: Number,
      default: 0,
      min: 0,
    },

    bottomNamePrice: {
      type: Number,
      default: 0,
      min: 0,
    },

    price: {
      type: Number,
      default: 0,
      min: 0,
    },

    type: {
      type: String,
      enum: ["name", "logo"],
      default: "name",
    },

    instructions: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
  },
  {
    _id: false,
  },
);

const orderItemSchema = new Schema(
  {
    productId: {
      type: String,
      required: true,
      trim: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      trim: true,
    },

    image: {
      type: String,
      default: "",
      trim: true,
    },

    price: {
      type: Number,
      required: true,
      min: 0,
    },

    /*
     * Selling price before embroidery.
     *
     * Size surcharge is already included
     * in this amount where applicable.
     */
    basePrice: {
      type: Number,
      default: 0,
      min: 0,
    },

    /*
     * Scrub size surcharge: +₹250 if any selected size is XXL or above.
     */
    sizeSurcharge: {
      type: Number,
      default: 0,
      min: 0,
    },

    /*
     * Original MRP before product discount.
     */
    mrp: {
      type: Number,
      default: 0,
      min: 0,
    },

    discountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    discountAmount: {
      type: Number,
      default: 0,
      min: 0,
    },

    /*
     * Scrub purchase configuration.
     * Existing/older products can leave these blank.
     */
    purchaseType: {
      type: String,
      enum: ["set", "top", "bottom", ""],
      default: "",
    },

    inventoryTrackedPart: {
      type: String,
      enum: ["", "top"],
      default: "",
    },

    topSize: {
      type: String,
      default: "",
      trim: true,
    },

    bottomSize: {
      type: String,
      default: "",
      trim: true,
    },

    size: {
      type: String,
      required: true,
      trim: true,
    },

    color: {
      type: String,
      required: true,
      trim: true,
    },

    quantity: {
      type: Number,
      required: true,
      min: 1,
    },

    cartKey: {
      type: String,
      default: "",
      trim: true,
    },

    embroidery: {
      type: embroiderySchema,
      default: undefined,
    },
  },
  {
    _id: false,
  },
);

const shippingAddressSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 100,
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      match: /^[6-9]\d{9}$/,
    },

    email: {
      type: String,
      default: "",
      trim: true,
      lowercase: true,
    },

    addressLine1: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },

    addressLine2: {
      type: String,
      default: "",
      trim: true,
      maxlength: 250,
    },

    landmark: {
      type: String,
      default: "",
      trim: true,
      maxlength: 150,
    },

    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    state: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },

    pinCode: {
      type: String,
      required: true,
      trim: true,
      match: /^\d{6}$/,
    },

    country: {
      type: String,
      default: "India",
      trim: true,
    },
  },
  {
    _id: false,
  },
);

const pricingSchema = new Schema(
  {
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },

    discount: {
      type: Number,
      default: 0,
      min: 0,
    },

    shippingCharge: {
      type: Number,
      required: true,
      min: 0,
    },

    codCharge: {
      type: Number,
      default: 0,
      min: 0,
    },

    gstIncluded: {
      type: Number,
      required: true,
      min: 0,
    },

    total: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    _id: false,
  },
);

const whatsappAttemptSchema = new Schema(
  {
    token: { type: String, required: true },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["sending", "accepted", "failed", "unknown"],
      required: true,
    },
    code: { type: String, default: "" },
    providerCode: { type: String, default: "" },
    message: { type: String, default: "" },
    requestId: { type: String, default: "" },
    httpStatus: { type: Number },
    responseBody: { type: String, default: "" },
  },
  { _id: false },
);

const whatsappNotificationSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["sending", "accepted", "failed", "unknown"],
    },
    token: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
    code: { type: String },
    providerCode: { type: String },
    message: { type: String },
    requestId: { type: String },
    httpStatus: { type: Number },
    responseBody: { type: String },
    attempts: { type: [whatsappAttemptSchema], default: undefined },
  },
  { _id: false },
);

const shippingQuoteSchema = new Schema(
  {
    serviceability: {
      type: String,
      enum: ["unknown", "serviceable", "unserviceable"],
      default: "unknown",
    },
    amount: { type: Number, min: 0, default: null },
    currency: { type: String, default: "" },
    estimatedDelivery: { type: String, default: "" },
    source: { type: String, default: "" },
    quotedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null },
    approximate: { type: Boolean, default: false },
  },
  { _id: false },
);

const providerShippingSchema = new Schema(
  {
    quote: { type: shippingQuoteSchema, default: undefined },
    orderId: { type: String, default: "" },
    shipmentId: { type: String, default: "" },
    awb: { type: String, default: "" },
    pickupRequestId: { type: String, default: "" },
    trackingUrl: { type: String, default: "" },
    trackingStatus: { type: String, default: "" },
    trackingUpdatedAt: { type: Date, default: null },
    errorCode: {
      type: String,
      enum: ["", "PROVIDER_UNAVAILABLE", "PROVIDER_REJECTED", "INVALID_RESPONSE"],
      default: "",
    },
  },
  { _id: false },
);

const shippingBookingSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["not_started", "processing", "booked", "succeeded", "failed", "unknown"],
      default: "not_started",
    },
    attemptToken: { type: String, default: "" },
    merchantReference: { type: String, default: "" },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    reconciliationStatus: {
      type: String,
      enum: ["not_required", "required", "resolved"],
      default: "not_required",
    },
    errorCode: {
      type: String,
      enum: ["", "BOOKING_OUTCOME_UNKNOWN", "PROVIDER_UNAVAILABLE", "PROVIDER_REJECTED", "INVALID_RESPONSE"],
      default: "",
    },
  },
  { _id: false },
);

const shiprocketSyncSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["processing", "synced", "failed", "unknown"],
    },
    attemptToken: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
    errorCode: { type: String },
  },
  { _id: false },
);

const orderSchema = new Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    invoiceAccessToken: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    checkoutIdempotencyKey: {
      type: String,
      select: false,
    },

    checkoutRequestHash: {
      type: String,
      select: false,
    },

    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },

    customer: {
      type: shippingAddressSchema,
      required: true,
    },

    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator(items: unknown[]) {
          return Array.isArray(items) && items.length > 0;
        },
        message: "The order must contain at least one product.",
      },
    },

    pricing: {
      type: pricingSchema,
      required: true,
    },

    couponCode: {
      type: String,
      default: "",
      trim: true,
      uppercase: true,
    },

    paymentMethod: {
      type: String,
      enum: ["prepaid", "cod"],
      required: true,
    },

    paymentStatus: {
      type: String,
      enum: [
        "pending",
        "paid",
        "failed",
        "cod_pending",
        "refunded",
      ],
      required: true,
      default: "pending",
    },

    orderStatus: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "processing",
        "cancelled",
        "shipped",
        "out_for_delivery",
        "delivered",
        "returned",
      ],
      required: true,
      default: "pending",
      index: true,
    },

    shipmentApprovalStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      required: true,
      default: "pending",
      index: true,
    },

    razorpayOrderId: {
      type: String,
      default: "",
      trim: true,
    },

    razorpayPaymentId: {
      type: String,
      default: "",
      trim: true,
    },

    shiprocketOrderId: {
      type: String,
      default: "",
      trim: true,
    },

    shiprocketShipmentId: {
      type: String,
      default: "",
      trim: true,
    },

    shiprocketSync: {
      type: shiprocketSyncSchema,
      default: undefined,
    },

    shiprocketAutoSyncEligible: {
      type: Boolean,
      default: false,
    },

    awbCode: {
      type: String,
      default: "",
      trim: true,
    },

    courierName: {
      type: String,
      default: "",
      trim: true,
    },

    trackingUrl: {
      type: String,
      default: "",
      trim: true,
    },

    selectedShippingProvider: {
      type: String,
      enum: ["shiprocket", "delhivery"],
      default: undefined,
    },

    shippingProviderSelectedAt: {
      type: Date,
      default: null,
    },

    shippingProviders: {
      shiprocket: { type: providerShippingSchema, default: undefined },
      delhivery: { type: providerShippingSchema, default: undefined },
    },

    shippingBooking: {
      type: shippingBookingSchema,
      default: undefined,
    },

    shippingAwbOperation: {
      type: shippingBookingSchema,
      default: undefined,
    },

    shippingPickupOperation: {
      type: shippingBookingSchema,
      default: undefined,
    },

    activeShippingProvider: {
      type: String,
      enum: ["shiprocket", "delhivery", ""],
      default: "",
      index: true,
    },

    delhiveryShipmentRef: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },

    delhiveryAwb: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },

    delhiveryStatus: {
      type: String,
      enum: [
        "not_started",
        "processing",
        "shipment_created",
        "ready_to_ship",
        "ready_for_pickup",
        "picked_up",
        "in_transit",
        "out_for_delivery",
        "delivered",
        "delivery_failed",
        "rto_initiated",
        "rto_delivered",
        "cancelled",
      ],
      default: "not_started",
      index: true,
    },

    delhiveryLabelUrl: {
      type: String,
      default: "",
      trim: true,
    },

    delhiveryLabelStatus: {
      type: String,
      enum: ["not_requested", "pending", "available", "failed"],
      default: "not_requested",
    },

    delhiveryPickupRequestId: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },

    delhiveryPickupStatus: {
      type: String,
      enum: ["not_required", "not_requested", "scheduled", "picked_up", "failed"],
      default: "not_requested",
    },

    delhiveryTrackingUrl: {
      type: String,
      default: "",
      trim: true,
    },

    delhiveryLatestScanAt: {
      type: Date,
      default: null,
    },

    delhiveryTrackingHistory: {
      type: [
        new Schema(
          {
            status: { type: String, default: "" },
            activity: { type: String, default: "" },
            location: { type: String, default: "" },
            scanAt: { type: Date, default: null },
            source: { type: String, default: "" },
            eventKey: { type: String, default: "" },
          },
          { _id: false },
        ),
      ],
      default: [],
    },

    delhiveryOperationStatus: {
      type: String,
      enum: ["idle", "processing", "succeeded", "failed", "unknown_timeout"],
      default: "idle",
      index: true,
    },

    delhiveryOperationLockUntil: {
      type: Date,
      default: null,
      index: true,
    },

    delhiveryOperationToken: {
      type: String,
      default: "",
      trim: true,
    },

    delhiveryLastError: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },

    shiprocketTrackingUpdatedAt: {
      type: Date,
      default: null,
    },

    adminOrderNotifiedAt: {
      type: Date,
      default: null,
    },

    customerOrderNotifiedAt: {
      type: Date,
      default: null,
    },

    whatsappNotifications: {
      admin: { type: whatsappNotificationSchema, default: undefined },
      customer: { type: whatsappNotificationSchema, default: undefined },
    },

    inventoryDeducted: {
      type: Boolean,
      default: false,
      index: true,
    },

    inventoryDeductedAt: {
      type: Date,
      default: null,
    },

    inventoryRestored: {
      type: Boolean,
      default: false,
    },

    inventoryRestoredAt: {
      type: Date,
      default: null,
    },

    inventoryReservationStatus: {
      type: String,
      enum: ["not_required", "reserved", "released"],
      default: "not_required",
    },

    inventoryReservationExpiresAt: {
      type: Date,
      default: null,
    },

    rewardPointsAwarded: {
      type: Number,
      default: 0,
      min: 0,
    },

    rewardAwardedAt: {
      type: Date,
      default: null,
    },

    adminNotes: {
      type: String,
      default: "",
      trim: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
  },
);

orderSchema.index({ "customer.phone": 1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index(
  { checkoutIdempotencyKey: 1 },
  {
    name: "checkout_idempotency_unique",
    unique: true,
    partialFilterExpression: { checkoutIdempotencyKey: { $type: "string" } },
  },
);

export type OrderDocument =
  InferSchemaType<
    typeof orderSchema
  >;

const Order =
  (models.Order as Model<OrderDocument>) ||
  model<OrderDocument>(
    "Order",
    orderSchema,
  );

export default Order;