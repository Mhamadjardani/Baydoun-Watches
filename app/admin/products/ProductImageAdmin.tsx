"use client";

import Link from "next/link";
import BulkDiscount from "./BulkDiscount";
import { useEffect, useMemo, useRef, useState } from "react";
import { brandLabel, productGender, searchProducts, subCategoryLabel } from "@/lib/search";
import { normalizeSubCategory } from "@/lib/type";

type Product = { slug: string; brand: string; title: string; imageCount: number; price: number; image: string; subCategory?: string | null; discount?: number | null; gender?: string | null; isOutOfStock?: boolean };
export type AdminFilters = { query: string; brand: string; collection: string; gender: string; status: string };
type Props = { products: Product[]; githubLogin: string; supabaseUrl: string; keystaticBasePath: string; initialFilters?: Partial<AdminFilters>; initialPage?: number };
const DEFAULT_FILTERS: AdminFilters = { query: "", brand: "all", collection: "all", gender: "all", status: "all" };
const GENDERS = ["Men", "Women", "Unisex", "Kids"];
const STATUSES = [
  { value: "all", label: "Any status" },
  { value: "sale", label: "On discount" },
  { value: "full", label: "No discount" },
  { value: "out", label: "Out of stock" },
  { value: "in", label: "In stock" },
];
const selectClass = "rounded-lg border border-white/10 bg-[#0d0d0d] px-3 py-2.5 text-sm text-white outline-none focus:border-[#e8d49a]";
const PAGE_SIZE = 24;
// Returning to the tab only re-syncs if the last sync is older than this.
const MIN_AUTO_SYNC_INTERVAL_MS = 60_000;
const ADMIN_VIEW_KEY = "admin-products-view";
type SavedView = AdminFilters & { page: number; top: number };

function browserKeystaticToken() {
  const githubToken = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith("keystatic-gh-access-token="))
    ?.split("=")[1];

  if (githubToken) return decodeURIComponent(githubToken);

  try {
    const cloudData = JSON.parse(localStorage.getItem("keystatic-cloud-access-token") ?? "null") as { token?: string; project?: string } | null;
    if (cloudData?.project === "baydoun-watches/baydoun-watches" && cloudData.token) {
      return cloudData.token;
    }
  } catch {
    return undefined;
  }

  return undefined;
}

function imageUrl(base: string, brand: string, sku: string, slot: number, version: number) {
  return `${base}/storage/v1/object/public/products/${brand}/${sku}/${slot}.webp?v=${version}`;
}

async function convertImageToWebP(file: File): Promise<File> {
  const sourceUrl = URL.createObjectURL(file);

  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not read selected image."));
      img.src = sourceUrl;
    });

    const canvas = document.createElement("canvas");
    const maxDimension = 2000;
    const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));

    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("This browser does not support image conversion.");
    }

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (!result) {
          reject(new Error("Could not convert the image to WebP."));
          return;
        }
        resolve(result);
      }, "image/webp", 0.82);
    });

    const baseName = file.name.replace(/\.[^/.]+$/, "") || "product-image";
    return new File([blob], `${baseName}.webp`, { type: "image/webp" });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function ImageSlot({ src, slot, title, busy, onSelect }: { src: string; slot: number; title: string; busy: boolean; onSelect: (file: File) => void }) {
  const [missing, setMissing] = useState(false);
  return (
    <label className="group relative flex aspect-square cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-[#e8d49a]/20 bg-[#0d0d0d] transition hover:border-[#e8d49a]">
      {!missing ? <img alt={`${title} image ${slot}`} className="h-full w-full object-contain p-2" onError={() => setMissing(true)} src={src} /> : <><span className="mb-2 grid h-9 w-9 place-items-center rounded-full bg-[#e8d49a]/10 text-xl text-[#e8d49a]">+</span><span className="px-2 text-center text-[11px] font-medium text-[#e8d49a]">Upload image {slot}</span><span className="mt-1 text-[10px] text-white/40">WebP only</span></>}
      <span className="absolute left-2 top-2 rounded-md bg-[#131313]/90 px-2 py-1 text-[10px] font-semibold text-[#e8d49a]">{slot}.webp</span>
      <span className="absolute inset-x-0 bottom-0 translate-y-full bg-[#131313]/90 px-2 py-2 text-center text-[10px] text-white transition group-hover:translate-y-0">Replace image {slot}</span>
      {busy && <span className="absolute inset-0 grid place-items-center bg-[#131313]/90 text-xs text-[#e8d49a]">Saving…</span>}
      <input accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" className="absolute inset-0 cursor-pointer opacity-0" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) onSelect(file); event.currentTarget.value = ""; }} type="file" />
    </label>
  );
}

export default function ProductImageAdmin({ products, githubLogin, supabaseUrl, keystaticBasePath, initialFilters, initialPage = 1 }: Props) {
  const [productData, setProductData] = useState(products);
  const [filters, setFilters] = useState<AdminFilters>({ ...DEFAULT_FILTERS, ...initialFilters });
  const { query, brand, collection, gender, status } = filters;
  const updateFilters = (changes: Partial<AdminFilters>) => { setFilters((current) => ({ ...current, ...changes })); setPage(1); };
  const [page, setPage] = useState(initialPage);
  const scroller = useRef<HTMLElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState<{ brand: string; sku: string; slot: number } | null>(null);
  const [dialog, setDialog] = useState<{ title: string; body: string; kind: "success" | "error" } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [refreshRequest, setRefreshRequest] = useState(0);
  const [syncStatus, setSyncStatus] = useState("Not synced yet");
  const lastSyncAt = useRef(0);
  const retryAfterUntil = useRef(0);
  const brands = useMemo(() => [...new Set(productData.map((product) => product.brand))].sort(), [productData]);
  // Collections (subcategories) of the chosen brand, or of every brand.
  const collections = useMemo(() => {
    const options = new Map<string, string>();
    for (const product of productData) {
      if (brand !== "all" && product.brand !== brand) continue;
      const sub = normalizeSubCategory(product.subCategory, product.brand);
      if (sub) options.set(sub, subCategoryLabel(sub));
    }
    return [...options].sort((first, second) => first[1].localeCompare(second[1]));
  }, [brand, productData]);
  const filtered = useMemo(() => {
    const byFilters = productData.filter((product) => {
      if (brand !== "all" && product.brand !== brand) return false;
      if (collection !== "all" && normalizeSubCategory(product.subCategory, product.brand) !== collection) return false;
      if (gender !== "all" && productGender(product) !== gender) return false;
      const discounted = (product.discount ?? 0) > 0;
      if (status === "sale" && !discounted) return false;
      if (status === "full" && discounted) return false;
      if (status === "out" && !product.isOutOfStock) return false;
      if (status === "in" && product.isOutOfStock) return false;
      return true;
    });
    // Search matches name, SKU, brand, collection (G-Shock, Edifice…) and gender words (men, women…).
    return query.trim() ? searchProducts(byFilters, query).map((hit) => hit.product) : byFilters;
  }, [brand, collection, gender, status, productData, query]);
  const activeFilterCount = [brand !== "all", collection !== "all", gender !== "all", status !== "all", query.trim() !== ""].filter(Boolean).length;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visibleProducts = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const visibleKey = visibleProducts.map((product) => `${product.brand}:${product.slug}`).join(",");

  // One batched request for every visible product. Triggered on page/filter
  // change, by the Refresh button, and when returning to the tab after 60s.
  useEffect(() => {
    const syncProducts = async () => {
      if (!visibleKey || Date.now() < retryAfterUntil.current) return;
      lastSyncAt.current = Date.now();
      setSyncing(true);
      try {
        const token = browserKeystaticToken();
        const response = await fetch(`/api/admin/products?items=${encodeURIComponent(visibleKey)}`, { headers: token ? { "x-keystatic-access-token": token } : undefined, credentials: "include", cache: "no-store" });
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get("Retry-After")) || 60;
          retryAfterUntil.current = Date.now() + retryAfter * 1000;
          setSyncStatus(`GitHub is busy, retry in ${retryAfter}s`);
          return;
        }
        if (response.status === 401) { setSyncStatus("Sign in to Keystatic to sync"); return; }
        if (!response.ok) { setSyncStatus("Sync failed"); return; }
        const { products: latest } = await response.json() as { products: Product[] };
        const updates = new Map(latest.map((product) => [`${product.brand}/${product.slug}`, product]));
        if (updates.size) setProductData((current) => current.map((product) => { const update = updates.get(`${product.brand}/${product.slug}`); return update ? { ...product, ...update } : product; }));
        setSyncStatus(`Synced ${new Date().toLocaleTimeString()}`);
      } catch {
        setSyncStatus("Sync failed");
      } finally {
        setSyncing(false);
      }
    };

    // Debounced so typing in the search box doesn't fire a request per keystroke.
    const timer = window.setTimeout(() => void syncProducts(), refreshRequest ? 0 : 600);
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - lastSyncAt.current >= MIN_AUTO_SYNC_INTERVAL_MS) void syncProducts();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [visibleKey, refreshRequest]);
  useEffect(() => { const unlockScroll = () => { document.body.style.overflow = ""; document.documentElement.style.overflow = ""; }; unlockScroll(); window.addEventListener("pageshow", unlockScroll); return () => { window.removeEventListener("pageshow", unlockScroll); unlockScroll(); }; }, []);

  // Keep search, brand and page in the URL (replaceState, no new history entries) so the
  // browser Back button from Keystatic returns to the same filtered view.
  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (brand !== "all") params.set("brand", brand);
    if (collection !== "all") params.set("collection", collection);
    if (gender !== "all") params.set("gender", gender);
    if (status !== "all") params.set("status", status);
    if (currentPage > 1) params.set("page", String(currentPage));
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ""}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", next);
  }, [query, brand, collection, gender, status, currentPage]);

  // After "Edit details" -> Back, restore the filters and scroll position saved on click.
  // The URL usually still has the filters, but this also covers it losing them.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(ADMIN_VIEW_KEY) ?? "null") as SavedView | null;
      sessionStorage.removeItem(ADMIN_VIEW_KEY);
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (!saved || navigation?.type !== "back_forward") return;
      // Set the filters on the next frame, then scroll two frames later once React has rendered them.
      requestAnimationFrame(() => {
        setFilters({ ...DEFAULT_FILTERS, query: saved.query ?? "", brand: saved.brand ?? "all", collection: saved.collection ?? "all", gender: saved.gender ?? "all", status: saved.status ?? "all" });
        setPage(saved.page);
        requestAnimationFrame(() => requestAnimationFrame(() => { if (scroller.current) scroller.current.scrollTop = saved.top; }));
      });
    } catch { /* ignore bad or blocked storage */ }
  }, []);

  function rememberView() {
    try {
      const view: SavedView = { ...filters, page: currentPage, top: scroller.current?.scrollTop ?? 0 };
      sessionStorage.setItem(ADMIN_VIEW_KEY, JSON.stringify(view));
    } catch { /* ignore blocked storage */ }
  }

  function requestHeaders() {
    const token = browserKeystaticToken();
    return token ? { "x-keystatic-access-token": token } : undefined;
  }

  async function upload(brandName: string, sku: string, slot: number, file: File) {
    const key = `${brandName}/${sku}/${slot}`; setBusy(key); setMessage("");
    try {
      const converted = await convertImageToWebP(file);
      const formData = new FormData();
      formData.set("file", converted, `${slot}.webp`);

      const response = await fetch(`/api/admin/product-images?brand=${encodeURIComponent(brandName)}&sku=${encodeURIComponent(sku)}&slot=${slot}`, {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: requestHeaders(),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401) throw new Error("Your Keystatic session was not received. Sign in again in Keystatic, then return here.");
        throw new Error(data.error ?? "Upload failed");
      }
      setImageVersion((value) => value + 1);
      setDialog({ title: "Image saved", body: `${slot}.webp was replaced successfully. JPG/PNG uploads are automatically converted to WebP.`, kind: "success" });
    } catch (error) {
      setDialog({ title: "Upload failed", body: error instanceof Error ? error.message : "Upload failed", kind: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function remove(brandName: string, sku: string, slot: number) {
    if (slot <= 1) { setDialog({ title: "Image 1 cannot be deleted", body: "Keep at least one image slot. Replace image 1 instead.", kind: "error" }); return; }
    setConfirmDelete({ brand: brandName, sku, slot });
  }

  async function confirmRemove() {
    if (!confirmDelete) return;
    const { brand: brandName, sku, slot } = confirmDelete;
    setConfirmDelete(null);
    const key = `${brandName}/${sku}/${slot}`; setBusy(key); setMessage("");
    try { const response = await fetch(`/api/admin/product-images?brand=${encodeURIComponent(brandName)}&sku=${encodeURIComponent(sku)}&slot=${slot}`, { method: "DELETE", credentials: "include", headers: requestHeaders() }); const data = await response.json(); if (!response.ok) { if (response.status === 401) throw new Error("Your Keystatic session was not received. Sign in again in Keystatic, then return here."); throw new Error(data.error ?? "Delete failed"); } setProductData((current) => current.map((product) => product.brand === brandName && product.slug === sku ? { ...product, imageCount: data.imageCount } : product)); setImageVersion((value) => value + 1); setDialog({ title: "Image deleted", body: `${slot}.webp was deleted and Image Count was updated.`, kind: "success" }); } catch (error) { setDialog({ title: "Delete failed", body: error instanceof Error ? error.message : "Delete failed", kind: "error" }); } finally { setBusy(null); }
  }

  return (
    <main ref={scroller} className="h-screen overflow-y-auto overscroll-contain bg-[#131313] px-4 py-6 text-white sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-7 rounded-2xl border border-[#e8d49a]/20 bg-[#1a1a1a] p-5 shadow-2xl shadow-black/20 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-5"><div><div className="mb-3 flex items-center gap-3"><span className="h-2 w-2 rounded-full bg-[#e8d49a] shadow-[0_0_12px_#e8d49a]" /><p className="text-xs font-semibold uppercase tracking-wide text-[#e8d49a]">Baydoun Watches · Studio</p></div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Product image library</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-white/55">Replace numbered product images without renaming them. Missing images appear as upload-ready slots. Press Refresh after editing products in Keystatic.</p></div><Link className="rounded-xl border border-[#e8d49a]/40 px-4 py-2.5 text-sm font-medium text-[#e8d49a] transition hover:bg-[#e8d49a] hover:text-[#131313]" href="/keystatic/">Open Keystatic ↗</Link></div>
          <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 border-t border-white/10 pt-4 text-xs text-white/45"><span>Session: <strong className="font-medium text-white/75">{githubLogin}</strong></span><span>{products.length} products</span><span>{syncing ? "Syncing…" : syncStatus}</span><button className="text-[#e8d49a] transition hover:text-white disabled:opacity-40" disabled={syncing} onClick={() => setRefreshRequest((value) => value + 1)} type="button">Refresh</button></div>
        </header>
        <BulkDiscount products={productData} requestHeaders={requestHeaders} />
        <section className="mb-6 rounded-xl border border-white/10 bg-[#1a1a1a] p-3">
          <div className="flex flex-wrap items-center gap-3">
            <input className="min-w-64 flex-1 rounded-lg border border-white/10 bg-[#0d0d0d] px-3 py-2.5 text-sm text-white outline-none placeholder:text-white/30 focus:border-[#e8d49a]" onChange={(event) => updateFilters({ query: event.target.value })} placeholder="Search name, SKU, brand, collection (G-Shock, Edifice…) or men / women…" type="search" value={query} />
            <select aria-label="Brand" className={selectClass} onChange={(event) => updateFilters({ brand: event.target.value, collection: "all" })} value={brand}><option value="all">All brands</option>{brands.map((name) => <option key={name} value={name}>{brandLabel(name)}</option>)}</select>
            <select aria-label="Collection" className={selectClass} onChange={(event) => updateFilters({ collection: event.target.value })} value={collection}><option value="all">All collections</option>{collections.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            <select aria-label="Gender" className={selectClass} onChange={(event) => updateFilters({ gender: event.target.value })} value={gender}><option value="all">All genders</option>{GENDERS.map((name) => <option key={name} value={name}>{name}</option>)}</select>
            <select aria-label="Status" className={selectClass} onChange={(event) => updateFilters({ status: event.target.value })} value={status}>{STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 px-1 text-xs text-white/45">
            <span>Showing {visibleProducts.length} of {filtered.length}{filtered.length !== productData.length ? ` (${productData.length} total)` : ""}</span>
            {activeFilterCount > 0 && <button className="text-[#e8d49a] transition hover:text-white" onClick={() => updateFilters(DEFAULT_FILTERS)} type="button">Clear filters</button>}
          </div>
        </section>
        {message && <div className="mb-5 rounded-xl border border-[#e8d49a]/30 bg-[#e8d49a]/10 px-4 py-3 text-sm text-[#e8d49a]">{message}</div>}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{visibleProducts.map((product) => <article className="overflow-hidden rounded-2xl border border-white/10 bg-[#1a1a1a] transition hover:border-[#e8d49a]/40" key={`${product.brand}/${product.slug}`}><div className="relative aspect-[1.15] bg-[#f8f7f2] p-4"><img alt={product.title} className="h-full w-full object-contain" src={`${product.image}?v=${imageVersion}`} /><span className="absolute left-3 top-3 rounded-md bg-[#131313]/90 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#e8d49a]">{product.brand}</span></div><div className="p-4"><h2 className="truncate font-medium">{product.title}</h2><p className="mt-1 truncate text-xs text-white/45">{product.slug} · {product.imageCount} image{product.imageCount === 1 ? "" : "s"}{normalizeSubCategory(product.subCategory, product.brand) ? ` · ${subCategoryLabel(normalizeSubCategory(product.subCategory, product.brand))}` : ""}{productGender(product) ? ` · ${productGender(product)}` : ""}{(product.discount ?? 0) > 0 ? ` · -${product.discount}%` : ""}</p><div className="mt-4 grid grid-cols-2 gap-2">{Array.from({ length: product.imageCount }, (_, index) => { const slot = index + 1; const key = `${product.brand}/${product.slug}/${slot}`; return <ImageSlot busy={busy === key} key={`${slot}-${imageVersion}`} onSelect={(file) => void upload(product.brand, product.slug, slot, file)} slot={slot} src={imageUrl(supabaseUrl, product.brand, product.slug, slot, imageVersion)} title={product.title} />; })}</div><div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs"><button className="text-white/45 transition hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40" disabled={product.imageCount <= 1 || busy !== null} onClick={() => void remove(product.brand, product.slug, product.imageCount)} type="button">Delete last</button><a className="font-medium text-[#e8d49a] transition hover:text-white" onClick={rememberView} href={`${keystaticBasePath}/collection/${product.brand}/item/${product.slug}`}>Edit details →</a></div></div></article>)}</div>
        <nav className="mt-8 flex items-center justify-center gap-4" aria-label="Product pagination"><button className="rounded-lg border border-white/10 px-3 py-2 text-sm text-white/60 transition hover:border-[#e8d49a] hover:text-[#e8d49a] disabled:opacity-30" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} type="button">← Previous</button><span className="text-sm text-white/50">Page <strong className="text-white">{currentPage}</strong> of {totalPages}</span><button className="rounded-lg border border-white/10 px-3 py-2 text-sm text-white/60 transition hover:border-[#e8d49a] hover:text-[#e8d49a] disabled:opacity-30" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)} type="button">Next →</button></nav>
      </div>
      {confirmDelete && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-2xl border border-[#e8d49a]/30 bg-[#1a1a1a] p-6 shadow-2xl"><div className="mb-4 grid h-11 w-11 place-items-center rounded-full bg-red-400/10 text-xl text-red-300">!</div><h2 className="text-xl font-semibold">Delete image?</h2><p className="mt-2 text-sm leading-6 text-white/55">This permanently deletes <strong className="text-white">{confirmDelete.slot}.webp</strong> for <strong className="text-white">{confirmDelete.sku}</strong> and reduces its Image Count. This cannot be undone.</p><div className="mt-6 flex justify-end gap-3"><button className="rounded-lg border border-white/10 px-4 py-2 text-sm text-white/65 hover:border-white/30" onClick={() => setConfirmDelete(null)} type="button">Cancel</button><button className="rounded-lg bg-red-400 px-4 py-2 text-sm font-semibold text-[#131313] hover:bg-red-300" onClick={() => void confirmRemove()} type="button">Delete image</button></div></div></div>}
      {dialog && <div className="fixed inset-0 z-50 grid place-items-center bg-black/65 p-4 backdrop-blur-sm" role="dialog" aria-modal="true"><div className="w-full max-w-md rounded-2xl border border-[#e8d49a]/30 bg-[#1a1a1a] p-6 shadow-2xl"><div className={`mb-4 grid h-11 w-11 place-items-center rounded-full ${dialog.kind === "success" ? "bg-[#e8d49a]/10 text-[#e8d49a]" : "bg-red-400/10 text-red-300"}`}>{dialog.kind === "success" ? "✓" : "!"}</div><h2 className="text-xl font-semibold">{dialog.title}</h2><p className="mt-2 text-sm leading-6 text-white/55">{dialog.body}</p><div className="mt-6 flex justify-end"><button className="rounded-lg bg-[#e8d49a] px-4 py-2 text-sm font-semibold text-[#131313] hover:bg-[#f2e3ad]" onClick={() => setDialog(null)} type="button">Done</button></div></div></div>}
    </main>
  );
}
