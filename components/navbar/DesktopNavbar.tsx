"use client";

import React, { useMemo, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { MenuIcon, menuIcons, menuItems, type MenuItem } from "./menuItem";
import type { ProductCard } from "@/lib/type";
import { collectionShortcuts, searchProducts } from "@/lib/search";
import Image from "next/image";
import { useCommerceStore } from "@/store/useCommerceStore";
import { BRAND_LABELS, finalPrice, formatPrice } from "@/lib/showcase";

const DesktopNavbar: React.FC<{
  products: ProductCard[];
  handleMenuItemClick: (item: MenuItem | MenuIcon) => void;
  handleLogoClick: () => void;
  menuItems: typeof menuItems;
  menuIcons: typeof menuIcons;
  scrolled: boolean;
}> = ({
  products,
  handleMenuItemClick,
  handleLogoClick,
  menuItems,
  menuIcons,
  // scrolled,
}) => {
  const router = useRouter();
  const pathname = usePathname();
  const [isSearch, setIsSearch] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const cartItems = useCommerceStore((state) => state.cartItems);
  const wishlistItems = useCommerceStore((state) => state.wishlistItems);

  const getProductImage = (product: ProductCard) => {
    if (!product.image) return "/baydoun-logo.webp";
    return failedImages.has(product.image)
      ? "/baydoun-logo.webp"
      : product.image;
  };

  const markImageFailed = (image: string) => {
    if (!image) return;
    setFailedImages((current) => {
      if (current.has(image)) return current;
      const next = new Set(current);
      next.add(image);
      return next;
    });
  };

  const { searchResults, searchShortcuts, searchTotal } = useMemo(() => {
    const hits = searchProducts(products, searchValue);
    return {
      searchResults: hits.slice(0, 6).map((hit) => hit.product),
      searchShortcuts: collectionShortcuts(hits, searchValue),
      searchTotal: hits.length,
    };
  }, [products, searchValue]);

  const onShortcutSelect = (href: string) => {
    router.push(href);
    setSearchValue("");
    setIsSearch(false);
  };

  const onSearchSubmit = () => {
    const query = searchValue.trim();
    if (!query) return;

    router.push(`/search?query=${encodeURIComponent(query)}`);
    setSearchValue("");
    setIsSearch(false);
  };

  const onSearchSelect = (product: (typeof products)[number]) => {
    router.push(`/collections/${product.brand}/${product.slug}`);
    setSearchValue("");
    setIsSearch(false);
  };

  const cartProducts = useMemo(
    () =>
      cartItems
        .map((item) => {
          const product = products.find(
            (currentProduct) =>
              currentProduct.slug === item.productSlug &&
              currentProduct.brand === item.productBrand,
          );

          return product ? { product, quantity: item.quantity } : null;
        })
        .filter((item): item is { product: ProductCard; quantity: number } => Boolean(item)),
    [cartItems, products],
  );

  const wishlistProducts = useMemo(
    () =>
      wishlistItems
        .map((item) =>
          products.find(
            (product) =>
              product.slug === item.productSlug &&
              product.brand === item.productBrand,
          ),
        )
        .filter((product): product is ProductCard => Boolean(product)),
    [wishlistItems, products],
  );

  return (
    <header
      className="fixed inset-x-0 top-0 z-50 border-b border-gold/25 bg-paper/90 backdrop-blur-md transition-all duration-500 ease-in-out"
    >
      <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-6 px-6 py-4">
        <button
          type="button"
          onClick={handleLogoClick}
          aria-label="Baydoun Watches, home"
          className="flex cursor-pointer flex-col items-center leading-none"
        >
          <span className="font-serif text-[26px] font-medium tracking-[0.32em] text-gold-deep">BAYDOUN</span>
          <span className="mt-1 font-jost text-[10px] tracking-[0.55em] text-ink/50">WATCHES</span>
        </button>

        <nav className="items-center gap-6 flex flex-wrap">
          {menuItems.map((item, index) => (
            <button
              key={`${item.label}-${index}`}
              type="button"
              onClick={() => handleMenuItemClick(item)}
              className={`group relative cursor-pointer font-jost text-xs uppercase tracking-[0.18em] transition-colors lg:text-[13px] ${pathname === item.href ? "text-ink" : "text-ink/65"} hover:text-ink`}
            >
              <span className="pointer-events-none">{item.label}</span>
              <span
                className={`absolute inset-x-0 -bottom-2 h-px origin-left scale-x-0 bg-gold transition-transform duration-500 ease-[cubic-bezier(0.65,0,0.35,1)] ${pathname === item.href && "scale-x-100"} group-hover:scale-x-100`}
              />
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          {/* Always open. Results show while the field (or a result) has focus. */}
          <form
            className="relative flex w-56 items-center rounded-full border border-gold/20 bg-paper py-1 pl-1 pr-3 transition-colors focus-within:border-gold/60 2xl:w-72"
            onSubmit={(event) => {
              event.preventDefault();
              onSearchSubmit();
            }}
            onFocus={() => setIsSearch(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setIsSearch(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") (event.target as HTMLElement).blur();
            }}
          >
            <button
              type="submit"
              title="Search"
              aria-label="Search"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-ink transition hover:bg-gold/10 focus:outline-none"
            >
              {menuIcons[0].icon}
            </button>
            <input
              id="desktop-search-input"
              type="search"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Search our collection"
              aria-label="Search our collection"
              className="ml-1 min-w-0 flex-1 bg-transparent font-jost text-sm text-ink placeholder:text-ink/40 focus:outline-none"
            />

              {isSearch && searchValue.trim() && (
                <div className="absolute right-0 top-full z-50 mt-2 w-130 max-w-[90vw] max-h-80 overflow-y-auto rounded-3xl font-jost border border-gold/20 bg-paper/95 shadow-[0_20px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl">
                  {searchResults.length > 0 ? (
                    <>
                      {searchShortcuts.length > 0 && (
                        <div className="flex flex-wrap gap-2 border-b border-gold/20 px-4 py-3">
                          {searchShortcuts.map((shortcut) => (
                            <button
                              key={shortcut.href}
                              type="button"
                              onClick={() => onShortcutSelect(shortcut.href)}
                              className="cursor-pointer rounded-full border border-gold/40 px-3 py-1.5 text-xs text-ink transition hover:bg-gold/10"
                            >
                              {shortcut.label} <span className="tabular-nums text-ink/50">({shortcut.count})</span> →
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.map((product, index) => (
                        <button
                          key={product.slug + index}
                          type="button"
                          onClick={() => onSearchSelect(product)}
                          className="w-full px-4 py-2.5 text-left text-xs text-ink transition hover:bg-gold/10"
                        >
                          <div className="flex items-center gap-3">
                            <div className="shrink-0">
                              <div className="relative h-10 w-10 overflow-hidden rounded-md bg-[#f6f5f1]">
                                <Image
                                  src={getProductImage(product)}
                                  alt={product.title}
                                  fill
                                  sizes="40px"
                                  className="object-contain p-1"
                                  onError={() => markImageFailed(product.image ?? "")}
                                />
                              </div>
                            </div>

                            <div className="min-w-0 flex-1">
                              <span className="block font-semibold text-sm text-ink truncate">
                                {product.title}
                              </span>
                              <span className="block text-[10px] uppercase tracking-wide text-ink/55">
                                {BRAND_LABELS[product.brand] ?? product.brand}
                                {product.isOutOfStock && (
                                  <span className="text-red-400"> · Out of stock</span>
                                )}
                              </span>
                            </div>
                            <span className="shrink-0 text-right leading-tight">
                              <span className="block font-jost font-medium tabular-nums text-base text-ink">{formatPrice(finalPrice(product))}</span>
                              {(product.discount ?? 0) > 0 && (
                                <span className="block text-[11px] text-ink/40 line-through">{formatPrice(product.price)}</span>
                              )}
                            </span>
                          </div>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={onSearchSubmit}
                        className="w-full border-t border-gold/20 px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-ink transition hover:bg-gold/10"
                      >
                        See all {searchTotal} results for &quot;{searchValue.trim()}&quot;
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="px-4 py-3 text-sm text-ink/60">
                        No watches found. Try another term.
                      </div>
                      <button
                        type="button"
                        onClick={onSearchSubmit}
                        className="w-full border-t border-gold/20 px-4 py-3 text-left text-xs font-bold uppercase tracking-wide text-ink transition hover:bg-gold/10"
                      >
                        Search all for &quot;{searchValue.trim()}&quot;
                      </button>
                    </>
                  )}
                </div>
              )}
          </form>

          <div className="flex items-center gap-2">
            {menuIcons.slice(1).map((icon, index) => {
              const isCart = "href" in icon && icon.href === "/cart";
              const isWish = "href" in icon && icon.href === "/wishlist";

              return (
                <button
                  key={`icon-${index}`}
                  type="button"
                  title={"href" in icon ? icon.href.substring(1) : ""}
                  onClick={() => {
                    if ("href" in icon) handleMenuItemClick(icon);
                  }}
                  className="relative flex cursor-pointer h-12 w-12 items-center justify-center rounded-full border border-gold/20 bg-paper text-ink transition duration-300 ease-in-out hover:-translate-y-0.5 hover:bg-gold/10 focus:outline-none"
                >
                  {icon.icon}

                  {isCart && cartProducts.length > 0 && (
                    <div className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-ink animate-in fade-in zoom-in duration-200">
                      {cartProducts.length}
                    </div>
                  )}
                  {isWish && wishlistProducts.length > 0 && (
                    <div className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-ink animate-in fade-in zoom-in duration-200">
                      {wishlistProducts.length}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
};

export default DesktopNavbar;
