import { useEffect } from 'react';

const SITE_ORIGIN = 'https://educrate20.vercel.app';
const DEFAULT_TITLE = 'EduCrate — KTU B.Tech 2024 Scheme Notes, PYQs & Study Repository';
const DEFAULT_DESC =
  'EduCrate is a centralized academic repository for KTU B.Tech 2024 Scheme students. Access semester-wise notes, previous year question papers (PYQs), and study materials.';

function upsertMeta(attrName, attrValue, content) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonical(url) {
  let el = document.head.querySelector('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

/**
 * Updates document title, meta description, canonical URL, Open Graph/Twitter tags,
 * robots directive, and optional page-scoped JSON-LD structured data on route change.
 */
export default function usePageMeta({
  title = DEFAULT_TITLE,
  description = DEFAULT_DESC,
  path = '/',
  robots = 'index, follow',
  schema = null,
} = {}) {
  useEffect(() => {
    const canonicalUrl = `${SITE_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;

    document.title = title;
    upsertMeta('name', 'description', description);
    upsertMeta('name', 'robots', robots);
    upsertCanonical(canonicalUrl);

    upsertMeta('property', 'og:title', title);
    upsertMeta('property', 'og:description', description);
    upsertMeta('property', 'og:url', canonicalUrl);

    upsertMeta('name', 'twitter:title', title);
    upsertMeta('name', 'twitter:description', description);

    const existingSchema = document.head.querySelector('script[data-page-schema="true"]');
    if (existingSchema) {
      existingSchema.remove();
    }

    let scriptEl = null;
    if (schema) {
      scriptEl = document.createElement('script');
      scriptEl.type = 'application/ld+json';
      scriptEl.setAttribute('data-page-schema', 'true');
      scriptEl.textContent = JSON.stringify(schema);
      document.head.appendChild(scriptEl);
    }

    return () => {
      if (scriptEl && scriptEl.parentNode) {
        scriptEl.parentNode.removeChild(scriptEl);
      }
    };
  }, [title, description, path, robots, schema]);
}

