import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const targetHost = new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000").hostname;
const externalTarget = !["localhost", "127.0.0.1", "::1"].includes(targetHost);
const localDemoFlows = process.env.KhetBazaar_E2E_LOCAL_DEMO === "1";

function localDemoLogin(role: string) {
  const row = readFileSync("LOCAL_DEMO_CREDENTIALS.txt", "utf8").split(/\r?\n/).find(line => line.startsWith(`${role}: `));
  if (!row) throw new Error(`Missing local ${role} demo account credentials`);
  const [email, password] = row.slice(role.length + 2).split(" / ");
  if (!email || !password) throw new Error(`Invalid local ${role} demo account credentials`);
  return { email, password };
}

async function signInAs(page: import("@playwright/test").Page, role: string) {
  const credentials = localDemoLogin(role);
  await page.goto("/login");
  await page.getByLabel("Email").fill(credentials.email);
  await page.getByLabel("Password").fill(credentials.password);
  const workspace = role;
  await page.getByLabel("Sign in to").selectOption(workspace);
  const loginResponse = page.waitForResponse(response => response.url().endsWith("/api/auth/login"));
  await page.getByRole("button", { name: "Sign in" }).click();
  expect((await loginResponse).ok()).toBe(true);
  const destination = role === "CUSTOMER" ? "account" : role === "VENDOR" ? "vendor" : role === "DELIVERY_PARTNER" ? "delivery" : "admin";
  await expect(page).toHaveURL(new RegExp(`/${destination}$`), { timeout: 20_000 });
  return credentials;
}

test("storefront and sign-in pages render", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Khet Se Bazaar Tak").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /KhetBazaar/ }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /fresh from the farm\. fair for everyone\./i })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  for (const accountType of ["Customer", "Seller", "Admin", "Staff"]) {
    await expect(page.getByLabel("Sign in to").getByRole("option", { name: accountType })).toBeAttached();
  }
  await expect(page.getByRole("link", { name: /forgot password/i })).toBeVisible();
  await page.goto("/login?error=verification");
  await expect(page.locator("main [role='alert']")).toContainText("sign-in link is invalid or expired");
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { name: "Reset password" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  await page.goto("/account/password");
  await expect(page).toHaveURL(/\/login$/);
  const mismatchResponse = await page.request.patch("/api/auth/password", {
    data: { password: "A-test-password-that-is-long-enough", confirmPassword: "A-different-test-password" },
  });
  expect(mismatchResponse.status()).toBe(400);
  await page.goto("/signup?type=VENDOR");
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await expect(page.getByLabel("Account type")).toHaveValue("VENDOR");
  await expect(page.getByText(/pending seller application/)).toBeVisible();
  await page.goto("/sell");
  const storeName = page.getByLabel(/Farm or store name/);
  await expect(storeName).toBeVisible();
  await expect(storeName).not.toHaveAttribute("required", "");
  await expect(page.getByLabel(/Website/)).not.toHaveAttribute("required", "");
  expect((await page.request.get("/khetbazaar-farm.svg")).ok()).toBe(true);
  await page.goto("/products");
  await expect(page.getByRole("heading", { name: "Products near me" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Use my location" })).toBeVisible();
  await page.goto("/vendor/products/new");
  await expect(page.getByLabel(/Product photo.*JPEG, PNG, or WebP/)).toBeVisible();
});

test("anonymous cart does not show protected checkout controls", async ({ page }) => {
  const protectedRequests: string[] = [];
  page.on("request", request => {
    const path = new URL(request.url()).pathname;
    if (path === "/api/addresses" || path === "/api/checkout") protectedRequests.push(path);
  });
  await page.goto("/cart");
  await expect(page.getByRole("status")).toContainText("Sign in with a customer account");
  await expect(page.getByRole("heading", { name: "Checkout" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Add a delivery address" })).toHaveCount(0);
  expect(protectedRequests).toEqual([]);
});

test("admin APIs reject anonymous access", async ({ request }) => {
  for (const route of ["/api/admin/settings", "/api/admin/products", "/api/vendor/dashboard", "/api/delivery/dashboard", "/api/orders"]) {
    const response = await request.get(route);
    expect(response.status(), route).toBe(403);
  }
  expect((await request.get("/api/messages")).status()).toBe(403);
  expect((await request.patch("/api/vendor/location", { data: {} })).status()).toBe(403);
  expect((await request.patch("/api/vendor/profile", { data: {} })).status()).toBe(403);
  expect((await request.post("/api/vendor/verification-document", { data: {} })).status()).toBe(403);
  expect((await request.post("/api/vendor/products", { data: {} })).status()).toBe(403);
  expect((await request.post("/api/admin/products", { data: {} })).status()).toBe(403);
  expect((await request.get("/api/admin/vendors/not-a-seller/verification-document")).status()).toBe(403);
  expect((await request.post("/api/products/nearby", { data: {} })).status()).toBe(400);
  expect((await request.get("/api/products/not-a-product/reviews")).status()).toBe(200);
});

test("admin workspace redirects anonymous users to sign in", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
});

test("login, signup, and product pages fit a mobile viewport", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const route of ["/login", "/signup?type=VENDOR", "/products", "/admin"]) {
    await page.goto(route);
    await expect(page.locator("main")).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(dimensions.documentWidth, `${route} has horizontal overflow`).toBeLessThanOrEqual(dimensions.viewportWidth);
  }
});

test("payment webhook rejects an unsigned event", async ({ request }) => {
  const response = await request.post("/api/payments/webhook", {
    headers: { "content-type": "application/json", "x-razorpay-event-id": "e2e-invalid-signature" },
    data: JSON.stringify({ event: "payment.captured", payload: {} }),
  });
  expect(response.status()).toBe(401);
});

test("local demo customer can sign in and view account/address data", async ({ page }) => {
  test.skip(externalTarget || !localDemoFlows, "Set KhetBazaar_E2E_LOCAL_DEMO=1 only when targeting a local development server.");
  const customer = await signInAs(page, "CUSTOMER");
  await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Password and security" })).toBeVisible();
  await expect(page.getByLabel("Confirm new password")).toBeVisible();
  await expect(page.getByText(customer.email)).toBeVisible();
  await page.getByRole("link", { name: "Saved addresses" }).click();
  await expect(page.getByRole("heading", { name: "Saved addresses" })).toBeVisible();
  await expect(page.getByText("Demo Home")).toBeVisible();
});

test("local demo vendor can sign in and see the seeded farm product", async ({ page }) => {
  test.skip(externalTarget || !localDemoFlows, "Set KhetBazaar_E2E_LOCAL_DEMO=1 only when targeting a local development server.");
  await signInAs(page, "VENDOR");
  await page.goto("/vendor");
  await expect(page.getByRole("heading", { name: "Demo Farm" })).toBeVisible();
  await expect(page.getByText(/Demo Farm Tomatoes/)).toBeVisible();
});

test("local demo administrator and delivery partner accounts open their workspaces", async ({ page }) => {
  test.skip(externalTarget || !localDemoFlows, "Set KhetBazaar_E2E_LOCAL_DEMO=1 only when targeting a local development server.");
  test.setTimeout(120_000);
  await signInAs(page, "ADMIN");
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin control center" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Staff access" })).toBeVisible();
  await expect(page.getByPlaceholder("Staff member email")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Admin platform settings" })).toBeVisible();
  const pendingProduct = page.locator("article.product").filter({ hasText: "Demo Pending Chickpeas" });
  const noPendingProducts = page.getByText("No products waiting for review.", { exact: true });
  await expect(pendingProduct.or(noPendingProducts)).toBeVisible();
  if (await pendingProduct.count()) {
    await pendingProduct.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByRole("status")).toContainText("Review saved and audit logged.");
  }
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await signInAs(page, "STAFF");
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin control center" })).toBeVisible();
  expect((await page.request.get("/api/admin/settings")).status()).toBe(403);
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  await page.goto("/login");
  await signInAs(page, "DELIVERY_PARTNER");
  await page.goto("/delivery");
  await expect(page.getByRole("heading", { name: "My deliveries" })).toBeVisible();
  await expect(page.getByText("Profile status: APPROVED")).toBeVisible();
});



