import { BRAND_LABELS } from "./showcase";
import { formatSubCategory, normalizeSubCategory, type Product } from "./type";

/**
 * Product search shared by the navbar, the /search page and /admin/products.
 *
 * - Punctuation and spacing are ignored: "g-shock", "g shock", "gshock" and "G-SHOCK" match alike.
 * - Gender words ("men", "women", "ladies", "kids"...) filter by the gender field instead of
 *   matching text, so "men" no longer matches every "women" watch.
 * - Each product match has a kind: "collection" (brand or subcategory), "name" (title or SKU)
 *   or "other" (description, specifications, features). Results are ranked in that order.
 * - A men's or women's search also returns unisex watches, as their own "unisex" kind ranked last.
 */

export type Gender = Product["gender"];
export type MatchKind = "collection" | "name" | "other" | "unisex";

export type SearchableProduct = {
  title: string;
  slug: string;
  brand: string;
  sku?: string;
  subCategory?: string | null;
  gender?: string | null;
  display?: string;
  description?: string;
  specifications?: readonly { readonly label: string; readonly value: string }[];
  features?: readonly string[];
};

const GENDER_WORDS: Record<string, Gender> = {
  men: "Men",
  man: "Men",
  mens: "Men",
  male: "Men",
  gents: "Men",
  gent: "Men",
  gentleman: "Men",
  gentlemen: "Men",
  women: "Women",
  woman: "Women",
  womens: "Women",
  female: "Women",
  ladies: "Women",
  lady: "Women",
  kids: "Kids",
  kid: "Kids",
  child: "Kids",
  children: "Kids",
  unisex: "Unisex",
};

/**
 * A product's gender for filtering, or null when it has none. Accessories (watch boxes,
 * rolls) are not for a gender even though the loader defaults every product to "Unisex".
 */
export const productGender = (product: { brand: string; gender?: string | null }): Gender | null =>
  product.brand === "accessories" ? null : ((product.gender as Gender | null | undefined) ?? "Unisex");

export const GENDER_LABELS: Record<Gender, string> = {
  Men: "Men's watches",
  Women: "Women's watches",
  Kids: "Kids' watches",
  Unisex: "Unisex watches",
};

// Filler words that carry no meaning in a watch shop ("watches for men" = "men").
const STOP_WORDS = new Set(["for", "the", "a", "an", "and", "with", "watch", "watches", "s"]);

/** Lowercase, drop accents and possessives, turn punctuation into spaces. */
export const normalizeSearchText = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const compact = (value: string) => value.replace(/ /g, "");

// Official spellings where the slug's word split is wrong.
const SUBCATEGORY_LABELS: Record<string, string> = {
  "g-shock": "G-Shock",
  "baby-g": "Baby-G",
  "pro-trek": "Pro Trek",
};

export const subCategoryLabel = (value: string) => SUBCATEGORY_LABELS[value] ?? formatSubCategory(value);

export const brandLabel = (brand: string) =>
  BRAND_LABELS[brand as keyof typeof BRAND_LABELS] ??
  brand.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export type ParsedQuery = {
  /** Words that must match text. */
  terms: string[];
  /** All text words joined with no spaces, for "gshock" ⇄ "g-shock" and partial SKUs. */
  phrase: string;
  /** Genders asked for ("men", "ladies"...). Empty means any. */
  genders: Gender[];
};

export function parseSearchQuery(query: string): ParsedQuery {
  const words = normalizeSearchText(query).split(" ").filter(Boolean);
  const genders = new Set<Gender>();
  const terms: string[] = [];

  for (const word of words) {
    const gender = GENDER_WORDS[word];
    if (gender) genders.add(gender);
    else terms.push(word);
  }

  let meaningful = terms.filter((term) => !STOP_WORDS.has(term));
  // "watch" alone (or "watch box") should still find something.
  if (meaningful.length === 0 && genders.size === 0) meaningful = terms;

  return { terms: meaningful, phrase: meaningful.join(""), genders: [...genders] };
}

type Indexed = {
  collection: string[];
  collectionWords: string;
  name: string;
  nameCompact: string;
  other: string;
  otherCompact: string;
};

// Products come from one catalogue load and keep their identity, so the
// normalized text is worked out once per product, not on every keystroke.
const indexCache = new WeakMap<object, Indexed>();

function indexProduct(product: SearchableProduct): Indexed {
  const cached = indexCache.get(product);
  if (cached) return cached;

  const subCategory = normalizeSubCategory(product.subCategory, product.brand);
  const collectionValues = [brandLabel(product.brand), product.brand, subCategory]
    .filter(Boolean)
    .map(normalizeSearchText);
  const name = normalizeSearchText([product.title, product.sku ?? product.slug].join(" "));
  const other = normalizeSearchText(
    [
      product.display ?? "",
      product.description ?? "",
      ...(product.specifications ?? []).map((spec) => `${spec.label} ${spec.value}`),
      ...(product.features ?? []),
    ].join(" "),
  );

  const indexed: Indexed = {
    collection: collectionValues.map(compact),
    collectionWords: ` ${collectionValues.join(" ")}`,
    name: ` ${name}`,
    nameCompact: compact(name),
    other: ` ${[...collectionValues, name, other].join(" ")}`,
    otherCompact: compact([...collectionValues, name, other].join(" ")),
  };
  indexCache.set(product, indexed);
  return indexed;
}

/** Every term starts a word somewhere in the text (text is space-prefixed). */
const allTermsStartWords = (terms: string[], text: string) =>
  terms.every((term) => text.includes(` ${term}`));

/** How a product matches the query, or null if it does not. */
export function matchProduct(product: SearchableProduct, parsed: ParsedQuery): MatchKind | null {
  if (parsed.genders.length === 0) return matchText(product, parsed);

  const gender = productGender(product);
  if (!gender) return null;
  if (parsed.genders.includes(gender)) return matchText(product, parsed);
  // "men" / "women" also lists unisex watches, in their own section after the rest.
  const wantsMenOrWomen = parsed.genders.includes("Men") || parsed.genders.includes("Women");
  if (gender === "Unisex" && wantsMenOrWomen && matchText(product, parsed)) return "unisex";
  return null;
}

/** How a product's text matches the query words (gender already checked). */
function matchText(product: SearchableProduct, parsed: ParsedQuery): MatchKind | null {
  const { terms, phrase } = parsed;
  // A gender-only query ("men"): every product of that gender, grouped as a collection.
  if (terms.length === 0) return parsed.genders.length > 0 ? "collection" : null;

  const indexed = indexProduct(product);

  if (
    allTermsStartWords(terms, indexed.collectionWords) ||
    (phrase.length >= 3 && indexed.collection.some((value) => value.includes(phrase)))
  ) {
    return "collection";
  }

  if (
    allTermsStartWords(terms, indexed.name) ||
    (phrase.length >= 3 && indexed.nameCompact.includes(phrase))
  ) {
    return "name";
  }

  // Loose text: a lone letter ("g" of "g shock") must sit next to the other words,
  // or "shock resistant" descriptions would count as G-Shock matches.
  const words = terms.filter((term) => term.length > 1);
  if (
    (words.length === 0 || allTermsStartWords(words, indexed.other)) &&
    (words.length === terms.length || indexed.otherCompact.includes(phrase))
  ) {
    return "other";
  }

  return null;
}

const KIND_RANK: Record<MatchKind, number> = { collection: 0, name: 1, other: 2, unisex: 3 };

export type SearchHit<T> = { product: T; kind: MatchKind };

/** Matching products, best kind first; within a kind the input order is kept. */
export function searchProducts<T extends SearchableProduct>(products: T[], query: string): SearchHit<T>[] {
  const parsed = parseSearchQuery(query);
  if (parsed.terms.length === 0 && parsed.genders.length === 0) return [];

  const hits: SearchHit<T>[] = [];
  for (const product of products) {
    const kind = matchProduct(product, parsed);
    if (kind) hits.push({ product, kind });
  }
  return hits.sort((first, second) => KIND_RANK[first.kind] - KIND_RANK[second.kind]);
}

export type CollectionShortcut = { label: string; count: number; href: string };

/**
 * Collection pages the query points at, e.g. "g-shock" → G-Shock (81),
 * "men" → Men's watches. Used for quick links above the navbar results.
 */
export function collectionShortcuts(hits: SearchHit<SearchableProduct>[], query: string): CollectionShortcut[] {
  const parsed = parseSearchQuery(query);
  const genderParams = parsed.genders.map((gender) => `gender=${encodeURIComponent(gender)}`);
  const collectionHits = hits.filter((hit) => hit.kind === "collection");

  if (parsed.terms.length === 0) {
    if (parsed.genders.length !== 1) return [];
    return [{ label: GENDER_LABELS[parsed.genders[0]], count: collectionHits.length, href: `/collections?${genderParams.join("&")}` }];
  }

  const groups = new Map<string, CollectionShortcut>();
  for (const { product } of collectionHits) {
    const subCategory = normalizeSubCategory(product.subCategory, product.brand);
    const subText = normalizeSearchText(subCategory);
    const subMatches =
      subText !== "" &&
      (allTermsStartWords(parsed.terms, ` ${subText}`) ||
        (parsed.phrase.length >= 3 && compact(subText).includes(parsed.phrase)));

    const params = [`brand=${encodeURIComponent(product.brand)}`];
    if (subMatches) params.push(`subCategory=${encodeURIComponent(subCategory)}`);
    params.push(...genderParams);

    const label = subMatches ? subCategoryLabel(subCategory) : brandLabel(product.brand);
    const key = params.join("&");
    const group = groups.get(key) ?? { label, count: 0, href: `/collections?${key}` };
    group.count += 1;
    groups.set(key, group);
  }

  return [...groups.values()].sort((first, second) => second.count - first.count).slice(0, 3);
}
