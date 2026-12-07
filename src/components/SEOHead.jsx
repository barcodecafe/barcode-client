import { useEffect } from 'react';

const upsertMeta = (attrKey, attrVal, content) => {
  if (!content || typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attrKey}="${attrVal}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrKey, attrVal);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
};

const upsertCanonical = (href) => {
  if (!href || typeof document === 'undefined') return;
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
};

/**
 * Updates document title, meta description, Open Graph, Twitter cards, canonical link,
 * and optional JSON-LD structured data for SEO & social link previews.
 */
export const SEOHead = ({
  title,
  description,
  image,
  type = 'website',
  url,
  noIndex = false,
  jsonLd = null,
}) => {
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const fullTitle = title ? `${title} | Barcode Restaurant Group` : 'Barcode Restaurant Group';
    const desc =
      description ||
      'Experience modern culinary craft at Barcode Restaurant Group. Order online for delivery or pickup across all branches.';
    const pageUrl = url || window.location.href;
    const ogImage = image || `${window.location.origin}/B.png`;

    document.title = fullTitle;
    upsertMeta('name', 'description', desc);
    upsertMeta('name', 'robots', noIndex ? 'noindex, nofollow' : 'index, follow');
    upsertCanonical(pageUrl);

    // Open Graph
    upsertMeta('property', 'og:type', type);
    upsertMeta('property', 'og:site_name', 'Barcode Restaurant Group');
    upsertMeta('property', 'og:title', fullTitle);
    upsertMeta('property', 'og:description', desc);
    upsertMeta('property', 'og:image', ogImage);
    upsertMeta('property', 'og:url', pageUrl);

    // Twitter
    upsertMeta('name', 'twitter:card', 'summary_large_image');
    upsertMeta('name', 'twitter:title', fullTitle);
    upsertMeta('name', 'twitter:description', desc);
    upsertMeta('name', 'twitter:image', ogImage);

    // Structured data (JSON-LD)
    const existingLd = document.head.querySelector('script[data-seo-jsonld="true"]');
    if (jsonLd) {
      const script = existingLd || document.createElement('script');
      script.type = 'application/ld+json';
      script.setAttribute('data-seo-jsonld', 'true');
      script.textContent = JSON.stringify(jsonLd);
      if (!existingLd) document.head.appendChild(script);
    } else if (existingLd) {
      existingLd.remove();
    }
  }, [title, description, image, type, url, noIndex, jsonLd]);

  return null;
};

export default SEOHead;
