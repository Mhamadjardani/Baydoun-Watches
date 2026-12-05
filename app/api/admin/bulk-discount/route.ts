import { NextResponse } from "next/server";

import { getAdminUser } from "../../../../lib/adminAuth";
import { GitHubRateLimitError, setGitHubCategoryDiscount } from "../../../../lib/githubContent";
import { PRODUCT_BRANDS, isSafeProductPathPart } from "../../../../lib/productAdmin";

export const runtime = "nodejs";

const noStore = { "Cache-Control": "private, no-store" };

/**
 * POST /api/admin/bulk-discount  { brand, subCategory?, discount }
 * Sets one discount on every product of a category (optionally one
 * subcategory) in a single GitHub commit. discount 0 removes it.
 */
export async function POST(request: Request) {
  const user = await getAdminUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: noStore });

  const body = (await request.json().catch(() => null)) as
    | { brand?: unknown; subCategory?: unknown; discount?: unknown }
    | null;
  const brand = typeof body?.brand === "string" ? body.brand : "";
  const subCategory = typeof body?.subCategory === "string" && body.subCategory ? body.subCategory : null;
  const discount = Number(body?.discount);

  if (!PRODUCT_BRANDS.has(brand)) {
    return NextResponse.json({ error: "Choose a valid category" }, { status: 400, headers: noStore });
  }
  if (subCategory && !isSafeProductPathPart(subCategory)) {
    return NextResponse.json({ error: "Invalid subcategory" }, { status: 400, headers: noStore });
  }
  if (!Number.isInteger(discount) || discount < 0 || discount > 90) {
    return NextResponse.json({ error: "Discount must be a whole number from 0 to 90" }, { status: 400, headers: noStore });
  }

  try {
    const result = await setGitHubCategoryDiscount(brand, subCategory, discount === 0 ? null : discount);
    return NextResponse.json(result, { headers: noStore });
  } catch (error) {
    if (error instanceof GitHubRateLimitError) {
      return NextResponse.json({ error: error.message }, { status: 429, headers: noStore });
    }
    const message = error instanceof Error ? error.message : "Bulk discount failed";
    const stale = /Update is not a fast forward|422/.test(message);
    return NextResponse.json(
      { error: stale ? "Products changed on GitHub at the same moment. Please try again." : message },
      { status: stale ? 409 : 500, headers: noStore },
    );
  }
}
