"use client";

import { inStockFirst } from "@/components/OutOfStockBadge";
import PageHeader from "@/components/showroom/PageHeader";
import WatchCard from "@/components/showroom/WatchCard";
import {
  collectionShortcuts,
  GENDER_LABELS,
  type MatchKind,
  parseSearchQuery,
  searchProducts,
} from "@/lib/search";
import type { ProductCard } from "@/lib/type";
import { useCatalog } from "@/lib/useCatalog";
import { useCommerceStore } from "@/store/useCommerceStore";
import { motion } from "framer-motion";
import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import toast from "react-hot-toast";

const PAGE_SIZE = 12;
// In the "All" view each section shows this many before its "View all" link.
const PREVIEW_SIZE = 8;
const KINDS: MatchKind[] = ["collection", "name", "other", "unisex"];

type Section = { kind: MatchKind; title: string; caption: string; products: ProductCard[] };

const SearchResultsPage = () => {
  const products = useCatalog();
  const searchParams = useSearchParams();
  const query = searchParams.get("query") || "";
  // Page and section live in the URL (?query=..&in=name&page=2), so Back returns to the same view.
  const requestedPage = Math.max(1, Number(searchParams.get("page")) || 1);
  const requestedKind = searchParams.get("in") as MatchKind | null;
  const updateParams = (changes: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    window.history.replaceState(null, "", `?${params.toString()}`);
  };
  const setPage = (nextPage: number) => updateParams({ page: nextPage > 1 ? String(nextPage) : null });
  const setKind = (kind: MatchKind | null) => updateParams({ in: kind, page: null });

  const wishlistItems = useCommerceStore((state) => state.wishlistItems);
  const hasHydrated = useCommerceStore((state) => state.hasHydrated);
  const toggleWishlist = useCommerceStore((state) => state.toggleWishlist);
  const normalizedQuery = query.trim().toLowerCase();

  const { sections, total, shortcuts } = useMemo(() => {
    const hits = searchProducts(products, normalizedQuery);
    const parsed = parseSearchQuery(normalizedQuery);
    const shortcuts = collectionShortcuts(hits, normalizedQuery);
    // The words that matched text, without the gender words ("casio women" → "casio").
    const textQuery = parsed.genders.length > 0 ? parsed.terms.join(" ") : query.trim();
    const genderNote =
      parsed.genders.length > 0 ? ` for ${parsed.genders.map((gender) => gender.toLowerCase()).join(" & ")}` : "";

    const collectionTitle =
      parsed.terms.length === 0
        ? parsed.genders.length === 1
          ? GENDER_LABELS[parsed.genders[0]]
          : "By gender"
        : shortcuts.length === 1
          ? `${shortcuts[0].label} collection`
          : "Brands & collections";

    const meta: Record<MatchKind, Omit<Section, "products" | "kind">> = {
      collection: {
        title: collectionTitle,
        caption:
          parsed.terms.length === 0
            ? "Every watch in this category."
            : `Watches from a brand or collection matching “${textQuery}”${genderNote}.`,
      },
      name: {
        title: "Name & reference",
        caption: `Watches with “${textQuery}” in their name or reference number${genderNote}.`,
      },
      other: {
        title: "Other matches",
        caption: `Watches whose details mention “${textQuery}”${genderNote}.`,
      },
      unisex: {
        title: "Unisex watches",
        caption:
          parsed.terms.length === 0
            ? "Designed for everyone, so they suit men and women alike."
            : `Unisex watches matching “${textQuery}”, designed for men and women alike.`,
      },
    };

    const sections = KINDS.map((kind) => ({
      kind,
      ...meta[kind],
      products: hits
        .filter((hit) => hit.kind === kind)
        .map((hit) => hit.product)
        .sort((first, second) => inStockFirst(first, second) || first.title.localeCompare(second.title)),
    })).filter((section) => section.products.length > 0);

    return { sections, total: hits.length, shortcuts };
  }, [normalizedQuery, products, query]);

  const activeSection = sections.find((section) => section.kind === requestedKind) ?? null;
  // One section (or a chosen one) is shown in full with pages; several are previewed stacked.
  const singleSection = activeSection ?? (sections.length === 1 ? sections[0] : null);
  const totalPages = singleSection ? Math.max(1, Math.ceil(singleSection.products.length / PAGE_SIZE)) : 1;
  // An old link may ask for a page past the end (fewer results now): show the last page.
  const page = Math.min(requestedPage, totalPages);
  const pageProducts = singleSection ? singleSection.products.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : [];

  // Scroll to the top only when the user changes page, section or query, not when
  // the page is first shown (e.g. coming Back from a watch), so the position is kept.
  const shownView = useRef(`${page}|${requestedKind}|${normalizedQuery}`);
  useEffect(() => {
    const view = `${page}|${requestedKind}|${normalizedQuery}`;
    if (shownView.current === view) return;
    shownView.current = view;
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
  }, [page, requestedKind, normalizedQuery]);

  const getPagination = () => {
    const delta = 1;
    const range: (number | "...")[] = [];
    for (let i = Math.max(2, page - delta); i <= Math.min(totalPages - 1, page + delta); i++) range.push(i);
    if (page - delta > 2) range.unshift("...");
    if (page + delta < totalPages - 1) range.push("...");
    range.unshift(1);
    if (totalPages > 1) range.push(totalPages);
    return range;
  };

  const renderGrid = (items: ProductCard[], key: string) => (
    <motion.ul
      key={key}
      initial="hidden"
      animate="show"
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.05 } } }}
      className="mt-8 grid grid-cols-2 gap-x-4 gap-y-12 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4"
    >
      {items.map((product) => {
        const wishlisted =
          hasHydrated &&
          wishlistItems.some((item) => item.productSlug === product.slug && item.productBrand === product.brand);
        return (
          <motion.li
            key={`${product.brand}-${product.slug}`}
            variants={{ hidden: { opacity: 0, y: 24 }, show: { opacity: 1, y: 0 } }}
            transition={{ duration: 0.6, ease: [0.2, 0.9, 0.1, 1] }}
          >
            <WatchCard
              product={product}
              wishlisted={wishlisted}
              onToggleWishlist={() => {
                toggleWishlist(product.brand, product.slug);
                toast.success(`${product.title} ${wishlisted ? "removed from" : "added to"} wishlist`);
              }}
            />
          </motion.li>
        );
      })}
    </motion.ul>
  );

  const sectionHeading = (section: Section) => (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gold/25 pb-4">
      <div>
        <h2 className="font-serif text-3xl font-light">
          {section.title}{" "}
          <span className="font-jost text-base tabular-nums text-ink/45">({section.products.length})</span>
        </h2>
        <p className="mt-1 font-jost text-sm text-ink/55">{section.caption}</p>
      </div>
      {!singleSection && section.products.length > PREVIEW_SIZE && (
        <button
          type="button"
          onClick={() => setKind(section.kind)}
          className="cursor-pointer font-jost text-sm tracking-[0.14em] text-gold-deep transition hover:text-ink"
        >
          View all {section.products.length} →
        </button>
      )}
    </div>
  );

  const tabClass = (active: boolean) =>
    `cursor-pointer rounded-full border px-4 py-2 font-jost text-sm transition ${
      active ? "border-ink bg-ink text-paper" : "border-gold/40 text-ink/70 hover:bg-gold/10 hover:text-ink"
    }`;

  return (
    <main className="min-h-screen bg-paper px-6 pb-24 pt-32 text-ink sm:px-10 xl:px-16">
      <div className="mx-auto max-w-[1500px]">
        <PageHeader
          eyebrow="Search"
          title={[query ? `“${query}”` : "Find a watch"]}
          caption={
            query
              ? `${total} ${total === 1 ? "watch matches" : "watches match"} your search.`
              : "Search by brand, collection, model, reference number, style, or men / women."
          }
          aside={
            <div className="inline-flex items-center gap-3 rounded-full border border-gold/40 px-5 py-3 font-jost text-sm text-ink/70">
              <Search size={16} className="text-gold-deep" />
              <span className="font-jost font-medium tabular-nums text-xl text-ink">{total}</span>
              results
            </div>
          }
        />

        {normalizedQuery && products.length === 0 ? (
          <p className="py-16 text-center font-jost text-sm tracking-[0.3em] text-gold-deep">Searching the collection</p>
        ) : !normalizedQuery ? (
          <div className="py-24 text-center">
            <p className="font-serif text-4xl font-light">What are you looking for?</p>
            <p className="mx-auto mt-4 max-w-md font-jost text-ink/60">
              Use the search in the menu to look up a brand, a collection like G-Shock, a model, a reference number, or
              men&apos;s and women&apos;s watches.
            </p>
          </div>
        ) : sections.length > 0 ? (
          <>
            {(sections.length > 1 || shortcuts.length > 0) && (
              <div className="mt-10 flex flex-wrap items-center gap-3">
                {sections.length > 1 && (
                  <>
                    <button type="button" onClick={() => setKind(null)} className={tabClass(!activeSection)}>
                      All <span className="tabular-nums opacity-60">({total})</span>
                    </button>
                    {sections.map((section) => (
                      <button
                        key={section.kind}
                        type="button"
                        onClick={() => setKind(section.kind)}
                        className={tabClass(activeSection?.kind === section.kind)}
                      >
                        {section.title} <span className="tabular-nums opacity-60">({section.products.length})</span>
                      </button>
                    ))}
                  </>
                )}
                {shortcuts.map((shortcut) => (
                  <Link
                    prefetch={false}
                    key={shortcut.href}
                    href={shortcut.href}
                    className="font-jost text-sm tracking-[0.1em] text-gold-deep transition hover:text-ink sm:ml-auto"
                  >
                    Browse {shortcut.label} with filters →
                  </Link>
                ))}
              </div>
            )}

            {singleSection ? (
              <section className="mt-12">
                {sectionHeading(singleSection)}
                {renderGrid(pageProducts, `${normalizedQuery}-${singleSection.kind}-${page}`)}
                {totalPages > 1 && (
                  <nav aria-label="Pages" className="mt-16 flex items-center justify-center gap-2 font-jost">
                    {getPagination().map((item, index) =>
                      item === "..." ? (
                        <span key={`dots-${index}`} className="px-2 text-ink/30">
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setPage(item)}
                          aria-current={item === page ? "page" : undefined}
                          className={`grid h-11 w-11 cursor-pointer place-items-center rounded-full text-sm tabular-nums transition-all ${
                            item === page ? "bg-ink text-paper" : "text-ink/60 hover:bg-[#f6f5f1] hover:text-ink"
                          }`}
                        >
                          {item}
                        </button>
                      ),
                    )}
                  </nav>
                )}
              </section>
            ) : (
              sections.map((section) => (
                <section key={section.kind} className="mt-16">
                  {sectionHeading(section)}
                  {renderGrid(section.products.slice(0, PREVIEW_SIZE), `${normalizedQuery}-${section.kind}-preview`)}
                </section>
              ))
            )}
          </>
        ) : (
          <div className="py-24 text-center">
            <p className="font-serif text-4xl font-light">No watches found for “{query}”.</p>
            <p className="mx-auto mt-4 max-w-md font-jost text-ink/60">
              Try a brand like Casio, a collection like G-Shock, a model number, or a broader word such as
              “chronograph”.
            </p>
            <Link
              prefetch={false}
              href="/collections"
              className="group relative mt-8 inline-flex overflow-hidden rounded-full bg-ink px-8 py-4 font-jost text-sm tracking-[0.14em] text-paper"
            >
              <span className="absolute inset-0 origin-left scale-x-0 bg-gold transition-transform duration-500 ease-[cubic-bezier(0.65,0,0.35,1)] group-hover:scale-x-100" />
              <span className="relative transition-colors group-hover:text-ink">Browse the collection</span>
            </Link>
          </div>
        )}
      </div>
    </main>
  );
};

export default SearchResultsPage;
