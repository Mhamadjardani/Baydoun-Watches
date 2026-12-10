// Rendered inside ProductImageAdmin (a client component), so it can take callback props.
import { useMemo, useState } from "react";

type Item = { brand: string; subCategory?: string | null; discount?: number | null };

const BRAND_NAMES: Record<string, string> = {
  calvinKlein: "Calvin Klein",
  casio: "Casio",
  lacoste: "Lacoste",
  omorfia: "Omorfia",
  rovina: "Rovina",
  tommyHilfiger: "Tommy Hilfiger",
  qq: "Q&Q",
  accessories: "Accessories",
  "g-shock": "G-Shock",
  "baby-g": "Baby-G",
};

const label = (value: string) =>
  BRAND_NAMES[value] ?? value.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const subOf = (item: Item) => (item.subCategory ? item.subCategory : "general");

/**
 * Sets one discount on every product of a category (optionally one
 * subcategory) in a single GitHub commit, so the site rebuilds once.
 */
export default function BulkDiscount({
  products,
  requestHeaders,
}: {
  products: Item[];
  requestHeaders: () => Record<string, string> | undefined;
}) {
  const brands = useMemo(() => [...new Set(products.map((p) => p.brand))].sort((a, b) => label(a).localeCompare(label(b))), [products]);
  const [brand, setBrand] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const [discount, setDiscount] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const subCategories = useMemo(
    () => [...new Set(products.filter((p) => p.brand === brand).map(subOf))].sort(),
    [products, brand],
  );
  const matching = products.filter((p) => p.brand === brand && (!subCategory || subOf(p) === subCategory));
  const value = Number(discount);
  const valid = brand !== "" && discount.trim() !== "" && Number.isInteger(value) && value >= 0 && value <= 90;
  const target = `${label(brand)}${subCategory ? ` · ${label(subCategory)}` : ""}`;

  async function apply() {
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch("/api/admin/bulk-discount", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", ...requestHeaders() },
        body: JSON.stringify({ brand, subCategory: subCategory || null, discount: value }),
      });
      const data = (await response.json()) as { error?: string; matched?: number; changed?: number };
      if (!response.ok) throw new Error(data.error ?? `Failed (${response.status})`);
      setResult({
        ok: true,
        text: data.changed
          ? `Saved: ${data.changed} of ${data.matched} ${target} products now ${value === 0 ? "have no discount" : `have ${value}% off`}. The site will update in a few moments.`
          : `Nothing to change: all ${data.matched} ${target} products already ${value === 0 ? "have no discount" : `have ${value}% off`}.`,
      });
    } catch (error) {
      setResult({ ok: false, text: error instanceof Error ? error.message : "Bulk discount failed" });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const field =
    "rounded-lg border border-white/10 bg-[#0d0d0d] px-3 py-2.5 text-sm text-white outline-none focus:border-[#e8d49a]/60";

  return (
    <section className="mb-6 rounded-xl border border-[#e8d49a]/20 bg-[#1a1a1a] p-4 sm:p-5">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-[#e8d49a]">Bulk discount</h2>
      <p className="mt-1 text-sm text-white/55">
        Set the same discount on every product in a category, or in one subcategory. Saved in one go, so the site
        rebuilds once. Use 0 to remove the discount.
      </p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-white/55">
          Category
          <select
            className={field}
            value={brand}
            onChange={(e) => {
              setBrand(e.target.value);
              setSubCategory("");
              setConfirming(false);
            }}
          >
            <option value="">Choose…</option>
            {brands.map((b) => (
              <option key={b} value={b}>{label(b)}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-white/55">
          Subcategory
          <select
            className={field}
            value={subCategory}
            disabled={!brand || subCategories.length < 2}
            onChange={(e) => {
              setSubCategory(e.target.value);
              setConfirming(false);
            }}
          >
            <option value="">All</option>
            {subCategories.map((s) => (
              <option key={s} value={s}>{label(s)}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-white/55">
          Discount %
          <input
            className={`${field} w-28`}
            type="number"
            min={0}
            max={90}
            step={1}
            inputMode="numeric"
            placeholder="e.g. 10"
            value={discount}
            onChange={(e) => {
              setDiscount(e.target.value);
              setConfirming(false);
            }}
          />
        </label>
        {!confirming ? (
          <button
            type="button"
            disabled={!valid || busy}
            onClick={() => setConfirming(true)}
            className="rounded-lg bg-[#e8d49a] px-5 py-2.5 text-sm font-semibold text-[#131313] transition hover:bg-[#f0dfae] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Apply
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#e8d49a]/40 bg-[#e8d49a]/10 px-3 py-2 text-sm">
            <span>
              Set <strong>{value === 0 ? "no discount" : `${value}% off`}</strong> on{" "}
              <strong>{matching.length}</strong> {target} products?
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={apply}
              className="rounded-md bg-[#e8d49a] px-3 py-1.5 font-semibold text-[#131313] disabled:opacity-50"
            >
              {busy ? "Saving…" : "Yes, apply"}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="text-white/60 hover:text-white">
              Cancel
            </button>
          </div>
        )}
      </div>
      {brand && !confirming && (
        <p className="mt-3 text-xs text-white/45">{matching.length} products in {target}.</p>
      )}
      {result && (
        <p className={`mt-3 text-sm ${result.ok ? "text-[#e8d49a]" : "text-red-400"}`}>{result.text}</p>
      )}
    </section>
  );
}
