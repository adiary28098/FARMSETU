import { describe, expect, it } from "vitest";
import { calculateCommissionPaise, calculateDiscountPaise, calculateVendorTotals, canTransitionOrder } from "./commerce";
import { createHmac } from "node:crypto";
import { verifyCheckoutSignature, verifyWebhookSignature } from "./razorpay";
import { canTransitionDelivery, decryptDeliveryOtp, encryptDeliveryOtp, hashDeliveryOtp, verifyDeliveryOtp } from "./delivery";
import { calculateAvailableSettlementPaise } from "./settlements";

describe("integer-paise commerce calculations", () => {
  it("calculates commission with half-up paise rounding", () => {
    expect(calculateCommissionPaise(10_000, 1_000)).toBe(1_000);
    expect(calculateCommissionPaise(1, 5_000)).toBe(1);
    expect(calculateCommissionPaise(1, 4_999)).toBe(0);
  });

  it("groups vendor totals without mixing vendors", () => {
    expect(calculateVendorTotals([
      { sellerId: "farm-a", unitPricePaise: 5_000, quantity: 2, commissionBps: 1_000 },
      { sellerId: "farm-a", unitPricePaise: 1_000, quantity: 1, commissionBps: 1_000 },
      { sellerId: "farm-b", unitPricePaise: 2_500, quantity: 1, commissionBps: 500 },
    ])).toEqual([
      { sellerId: "farm-a", subtotalPaise: 11_000, commissionPaise: 1_100, payablePaise: 9_900 },
      { sellerId: "farm-b", subtotalPaise: 2_500, commissionPaise: 125, payablePaise: 2_375 },
    ]);
  });

  it("caps percentage discounts and never discounts past subtotal", () => {
    expect(calculateDiscountPaise(10_000, 2_000, 1_000)).toBe(1_000);
    expect(calculateDiscountPaise(1_000, 10_000)).toBe(1_000);
  });

  it("rejects invalid monetary inputs and commission rates", () => {
    expect(() => calculateCommissionPaise(-1, 100)).toThrow(RangeError);
    expect(() => calculateCommissionPaise(100, 10_001)).toThrow(RangeError);
    expect(() => calculateVendorTotals([{ sellerId: "a", unitPricePaise: 100, quantity: 0, commissionBps: 1 }])).toThrow(RangeError);
  });
});

describe("order state rules", () => {
  it("allows supported next states and rejects skipped/unknown states", () => {
    expect(canTransitionOrder("PENDING", "PAYMENT_CONFIRMED")).toBe(true);
    expect(canTransitionOrder("PENDING", "DELIVERED")).toBe(false);
    expect(canTransitionOrder("REFUNDED", "PENDING")).toBe(false);
    expect(canTransitionOrder("UNKNOWN", "PENDING")).toBe(false);
  });
});

describe("Razorpay signature verification", () => {
  it("accepts only signatures produced with the server secrets", () => {
    process.env.RAZORPAY_KEY_ID = "rzp_test_key";
    process.env.RAZORPAY_KEY_SECRET = "test_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "hook_secret";
    const checkout = createHmac("sha256", "test_secret").update("order_123|pay_123").digest("hex");
    const body = "{\"event\":\"payment.captured\"}";
    const webhook = createHmac("sha256", "hook_secret").update(body).digest("hex");
    expect(verifyCheckoutSignature("order_123", "pay_123", checkout)).toBe(true);
    const tampered = `${checkout[0] === "0" ? "1" : "0"}${checkout.slice(1)}`;
    expect(verifyCheckoutSignature("order_123", "pay_123", tampered)).toBe(false);
    expect(verifyWebhookSignature(body, webhook)).toBe(true);
    expect(verifyWebhookSignature(`${body} `, webhook)).toBe(false);
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
  });
});

describe("delivery proof codes", () => {
  it("encrypts delivery codes and checks their salted digest", () => {
    process.env.OTP_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const otp = "013579";
    const hash = hashDeliveryOtp(otp);
    const encrypted = encryptDeliveryOtp(otp);
    expect(decryptDeliveryOtp(encrypted)).toBe(otp);
    expect(verifyDeliveryOtp(otp, hash)).toBe(true);
    expect(verifyDeliveryOtp("000000", hash)).toBe(false);
    expect(canTransitionDelivery("ASSIGNED", "ACCEPTED")).toBe(true);
    expect(canTransitionDelivery("ASSIGNED", "DELIVERED")).toBe(false);
    delete process.env.OTP_ENCRYPTION_KEY;
  });
});

describe("vendor settlement limits", () => {
  it("subtracts pending payout reservations from the seller ledger balance", () => {
    expect(calculateAvailableSettlementPaise(25_000, 5_000)).toBe(20_000);
    expect(calculateAvailableSettlementPaise(2_000, 5_000)).toBe(0);
    expect(() => calculateAvailableSettlementPaise(1, -1)).toThrow(RangeError);
  });
});
