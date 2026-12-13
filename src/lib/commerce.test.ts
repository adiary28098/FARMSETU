import { describe, expect, it } from "vitest";
import { calculateCommissionPaise, calculateDiscountPaise, calculateVendorTotals, canTransitionOrder } from "./commerce";
import { createHmac } from "node:crypto";
import { verifyCheckoutSignature, verifyWebhookSignature } from "./razorpay";
import { canTransitionDelivery, decryptDeliveryOtp, encryptDeliveryOtp, hashDeliveryOtp, verifyDeliveryOtp } from "./delivery";
import { calculateAvailableSettlementPaise } from "./settlements";
import { canAccessWorkspace, isMasterAdmin } from "./roles";
import { distanceKm } from "./geo";
import { detectProductImageFormat, PRODUCT_IMAGE_MAX_BYTES } from "./product-images";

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

describe("product image validation", () => {
  it("accepts supported signatures and rejects a spoofed content type", () => {
    expect(detectProductImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0]), "image/jpeg")?.extension).toBe("jpg");
    expect(detectProductImageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png")?.extension).toBe("png");
    expect(detectProductImageFormat(new TextEncoder().encode("RIFFxxxxWEBP"), "image/webp")?.extension).toBe("webp");
    expect(detectProductImageFormat(new TextEncoder().encode("<svg></svg>"), "image/svg+xml")).toBeNull();
    expect(detectProductImageFormat(new TextEncoder().encode("<svg></svg>"), "image/png")).toBeNull();
    const oversizedPng = new Uint8Array(PRODUCT_IMAGE_MAX_BYTES + 1);
    oversizedPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(detectProductImageFormat(oversizedPng, "image/png")).toBeNull();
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

describe("workspace role access", () => {
  it("allows Super Admins to enter the admin workspace", () => {
    expect(canAccessWorkspace("SUPER_ADMIN", [], "ADMIN")).toBe(true);
    expect(isMasterAdmin("ADMIN")).toBe(true);
    expect(isMasterAdmin("SUPER_ADMIN")).toBe(true);
  });

  it("allows staff with an admin grant without granting unrelated workspaces", () => {
    expect(canAccessWorkspace("CUSTOMER", ["FINANCE_ADMIN"], "ADMIN")).toBe(true);
    expect(canAccessWorkspace("CUSTOMER", ["FINANCE_ADMIN"], "SUPER_ADMIN")).toBe(false);
    expect(isMasterAdmin("FINANCE_ADMIN")).toBe(false);
    expect(canAccessWorkspace("CUSTOMER", [], "VENDOR")).toBe(false);
  });
});

describe("nearby product distance", () => {
  it("calculates geographic distances and rejects invalid coordinates", () => {
    expect(distanceKm(19.076, 72.878, 19.076, 72.878)).toBe(0);
    expect(distanceKm(0, 0, 0, 1)).toBeCloseTo(111.2, 0);
    expect(() => distanceKm(91, 0, 0, 0)).toThrow(RangeError);
  });
});
