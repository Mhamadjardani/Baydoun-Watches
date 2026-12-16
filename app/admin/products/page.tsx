import { getAdminUser } from "../../../lib/adminAuth";
import { getAllProducts, getAllProductsFromFiles } from "../../../lib/products";
import ProductImageAdmin from "./ProductImageAdmin";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

const firstValue = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function ProductAdminPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const user = await getAdminUser();
  const loadedProducts = await getAllProducts();
  const products = loadedProducts.length > 0 ? loadedProducts : await getAllProductsFromFiles();

  return (
    <ProductImageAdmin
      products={products}
      githubLogin={user?.login ?? "Not signed in"}
      supabaseUrl={process.env.SUPABASE_URL ?? ""}
      keystaticBasePath="/keystatic/branch/main"
      initialFilters={{
        query: firstValue(params.q),
        brand: firstValue(params.brand) || "all",
        collection: firstValue(params.collection) || "all",
        gender: firstValue(params.gender) || "all",
        status: firstValue(params.status) || "all",
      }}
      initialPage={Math.max(1, Number.parseInt(firstValue(params.page), 10) || 1)}
    />
  );
}
