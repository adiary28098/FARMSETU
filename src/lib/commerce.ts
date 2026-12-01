export type PricedCartLine = {
  sellerId: string;
  unitPricePaise: number;
  quantity: number;
  commissionBps: number;
};

export type VendorTotals = {
  sellerId: string;
  subtotalPaise: number;
  commissionPaise: number;
  payablePaise: number;
};

function safeInteger(value: number, name: string): bigint {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`${name} must be a non-negative safe integer`);
  return BigInt(value);
}

function toSafeNumber(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Calculated amount exceeds the supported range");
  return Number(value);
}

export function calculateCommissionPaise(grossPaise: number, commissionBps: number): number {
  const gross = safeInteger(grossPaise, "grossPaise");
  if (!Number.isInteger(commissionBps) || commissionBps < 0 || commissionBps > 10_000) throw new RangeError("commissionBps must be between 0 and 10000");
  return toSafeNumber((gross * BigInt(commissionBps) + 5_000n) / 10_000n);
}

export function calculateVendorTotals(lines: PricedCartLine[]): VendorTotals[] {
  const totals = new Map<string, { gross: bigint; commission: bigint }>();
  for (const line of lines) {
    if (!line.sellerId) throw new TypeError("sellerId is required");
    if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) throw new RangeError("quantity must be a positive safe integer");
    const gross = safeInteger(line.unitPricePaise, "unitPricePaise") * BigInt(line.quantity);
    if (gross > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError("Line amount exceeds the supported range");
    const commission = BigInt(calculateCommissionPaise(Number(gross), line.commissionBps));
    const current = totals.get(line.sellerId) ?? { gross: 0n, commission: 0n };
    current.gross += gross;
    current.commission += commission;
    totals.set(line.sellerId, current);
  }
  return [...totals.entries()].map(([sellerId, value]) => ({
    sellerId,
    subtotalPaise: toSafeNumber(value.gross),
    commissionPaise: toSafeNumber(value.commission),
    payablePaise: toSafeNumber(value.gross - value.commission),
  }));
}

export function calculateDiscountPaise(subtotalPaise: number, discountBps: number, maximumDiscountPaise?: number): number {
  const subtotal = safeInteger(subtotalPaise, "subtotalPaise");
  if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10_000) throw new RangeError("discountBps must be between 0 and 10000");
  let discount = (subtotal * BigInt(discountBps) + 5_000n) / 10_000n;
  if (maximumDiscountPaise !== undefined) {
    const maximum = safeInteger(maximumDiscountPaise, "maximumDiscountPaise");
    if (discount > maximum) discount = maximum;
  }
  return toSafeNumber(discount > subtotal ? subtotal : discount);
}

export const orderTransitions = {
  PENDING: ["PAYMENT_CONFIRMED", "CANCELLED"],
  PAYMENT_CONFIRMED: ["PROCESSING", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"],
  PROCESSING: ["READY_FOR_PICKUP", "CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"],
  READY_FOR_PICKUP: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["DELIVERED"],
  DELIVERED: ["REFUNDED", "PARTIALLY_REFUNDED"],
  CANCELLED: ["REFUNDED"],
  PARTIALLY_REFUNDED: ["REFUNDED"],
  REFUNDED: [],
} as const;

export type OrderState = keyof typeof orderTransitions;
export function canTransitionOrder(from: string, to: string): boolean {
  return Object.hasOwn(orderTransitions, from) && (orderTransitions[from as OrderState] as readonly string[]).includes(to);
}
