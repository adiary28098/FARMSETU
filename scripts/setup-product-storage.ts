import { createClient } from "@supabase/supabase-js";
import {
  PRODUCT_IMAGE_BUCKET,
  PRODUCT_IMAGE_MAX_BYTES,
  PRODUCT_IMAGE_MIME_TYPES,
} from "../src/lib/product-images";
import {
  SELLER_VERIFICATION_BUCKET,
  SELLER_VERIFICATION_MAX_BYTES,
  SELLER_VERIFICATION_MIME_TYPES,
} from "../src/lib/seller-verification";

async function main() {
  if (process.env.FARMSETU_ENV !== "staging") {
    throw new Error("Refusing to configure product storage: set FARMSETU_ENV=staging explicitly.");
  }
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  const expectedProjectRef = process.env.FARMSETU_EXPECTED_SUPABASE_PROJECT_REF;
  if (!url || !secret || !expectedProjectRef) {
    throw new Error("Set staging SUPABASE_URL, SUPABASE_SECRET_KEY, and FARMSETU_EXPECTED_SUPABASE_PROJECT_REF privately.");
  }
  const projectUrl = new URL(url);
  if (projectUrl.hostname.split(".")[0] !== expectedProjectRef) {
    throw new Error("SUPABASE_URL does not match FARMSETU_EXPECTED_SUPABASE_PROJECT_REF; refusing to change storage.");
  }

  const supabase = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: buckets, error: listError } = await supabase.storage.listBuckets();
  if (listError) throw new Error(`Could not inspect staging storage buckets: ${listError.message}`);

  const bucketExists = buckets.some(bucket => bucket.name === PRODUCT_IMAGE_BUCKET);
  if (!bucketExists) {
    const { error } = await supabase.storage.createBucket(PRODUCT_IMAGE_BUCKET, {
      public: true,
      fileSizeLimit: PRODUCT_IMAGE_MAX_BYTES,
      allowedMimeTypes: [...PRODUCT_IMAGE_MIME_TYPES],
    });
    if (error) throw new Error(`Could not create staging product-image bucket: ${error.message}`);
  } else {
    const { error } = await supabase.storage.updateBucket(PRODUCT_IMAGE_BUCKET, {
      public: true,
      fileSizeLimit: PRODUCT_IMAGE_MAX_BYTES,
      allowedMimeTypes: [...PRODUCT_IMAGE_MIME_TYPES],
    });
    if (error) throw new Error(`Could not configure staging product-image bucket: ${error.message}`);
  }

  const verificationBucketExists = buckets.some(bucket => bucket.name === SELLER_VERIFICATION_BUCKET);
  if (!verificationBucketExists) {
    const { error } = await supabase.storage.createBucket(SELLER_VERIFICATION_BUCKET, {
      public: false,
      fileSizeLimit: SELLER_VERIFICATION_MAX_BYTES,
      allowedMimeTypes: [...SELLER_VERIFICATION_MIME_TYPES],
    });
    if (error) throw new Error(`Could not create private seller-verification bucket: ${error.message}`);
  } else {
    const { error } = await supabase.storage.updateBucket(SELLER_VERIFICATION_BUCKET, {
      public: false,
      fileSizeLimit: SELLER_VERIFICATION_MAX_BYTES,
      allowedMimeTypes: [...SELLER_VERIFICATION_MIME_TYPES],
    });
    if (error) throw new Error(`Could not configure private seller-verification bucket: ${error.message}`);
  }

  console.log(`Configured product photos and private seller-verification storage for Supabase project ${expectedProjectRef}.`);
}

main().catch(error => {
  console.error("Product storage setup failed", error);
  process.exitCode = 1;
});
