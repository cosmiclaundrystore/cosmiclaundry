// Snapshot of the catalog that used to live in public/catalog.js.
// It seeds Supabase (scripts/generate-catalog-seed.mjs) and is the local fallback
// when Supabase is not configured. Supabase is the source of truth once it is set up.
import type { CatalogData } from "./types";

export const catalogSnapshot: CatalogData = {
  "collections": [
    {
      "id": "mona-lisa",
      "name": "Mona Lisa’s Laundry",
      "short": "Mona Lisa",
      "tagline": "Classic art. Different attitude.",
      "description": "Tren Lisa and Mona Lifta. Two familiar faces with a little extra attitude.",
      "featured": "tren-lisa",
      "tint": "#132b47",
      "accent": "#d1c5ad",
      "theme": "mona"
    },
    {
      "id": "family-guy",
      "name": "Family Guy’s Laundry",
      "short": "Family Guy",
      "tagline": "Straight out of Quahog.",
      "description": "A little deadpan. A lot of character. Megatron Griffin and a Stewie who doesn’t need it to make sense.",
      "featured": "megatron",
      "tint": "#132e4c",
      "accent": "#adcfff",
      "theme": "family"
    },
    {
      "id": "jujutsu-kaisen",
      "name": "Jujutsu Kaisen Laundry",
      "short": "Jujutsu Kaisen",
      "tagline": "Throughout heaven and earth.",
      "description": "Gojo, Sukuna and Toji. Three of the strongest, with the confidence to match.",
      "featured": "nah-id-win",
      "tint": "#1d2147",
      "accent": "#c5b6f2",
      "theme": "jjk"
    }
  ],
  "products": [
    {
      "id": "tren-lisa",
      "name": "Tren Lisa",
      "collection": "mona-lisa",
      "defaultColor": "black",
      "description": "The Tren Lisa artwork on an oversized tee.",
      "price": 3500
    },
    {
      "id": "mona-lifta",
      "name": "Mona Lifta",
      "collection": "mona-lisa",
      "defaultColor": "black",
      "description": "Mona Lisa, with a little extra strength. The Mona Lifta design on an oversized tee.",
      "price": 3500
    },
    {
      "id": "megatron",
      "name": "Megatron Griffin",
      "collection": "family-guy",
      "defaultColor": "white",
      "description": "Megatron Griffin artwork on an oversized tee.",
      "price": 3500
    },
    {
      "id": "stewie",
      "name": "It Doesn’t Have to Make Sense",
      "collection": "family-guy",
      "defaultColor": "black",
      "description": "Stewie, flexing. It doesn’t have to make sense when you look like this.",
      "price": 3500
    },
    {
      "id": "nah-id-win",
      "name": "Nah, I’d Win",
      "collection": "jujutsu-kaisen",
      "defaultColor": "black",
      "description": "Gojo Satoru, unbothered. Nah, I’d win.",
      "price": 3500
    },
    {
      "id": "know-your-place",
      "name": "Know Your Place",
      "collection": "jujutsu-kaisen",
      "defaultColor": "black",
      "description": "Sukuna on his throne. Know your place, you fool.",
      "price": 3500
    },
    {
      "id": "dont-work-for-free",
      "name": "I Don’t Work for Free",
      "collection": "jujutsu-kaisen",
      "defaultColor": "black",
      "description": "Toji Fushiguro. I don’t work for free.",
      "price": 3500
    }
  ],
  "commerce": {
    "mode": "preview",
    "currency": "LKR",
    "checkoutUrl": null
  },
  "featuredLabel": "Featured Collections"
};
