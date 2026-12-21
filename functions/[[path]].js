// Cloudflare Pages Function — Dynamic Open Graph Tags for Social Link Previews (Telegram, WhatsApp, etc.)
const resolveOgUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  if (raw.startsWith('/')) return `https://axonmarket.vip${raw}`;
  return `https://axonmarket-api.onrender.com/${raw}`;
};

const escapeHtmlAttr = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export async function onRequest(context) {
  const { request, next } = context;
  const userAgent = request.headers.get('user-agent') || '';

  // Detect social crawlers looking for link preview metadata
  const isSocialCrawler = /facebookexternalhit|Facebot|Twitterbot|TelegramBot|WhatsApp|LinkedInBot|Slackbot|Discordbot|Applebot|bingbot|Googlebot/i.test(userAgent);

  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/|\/$/g, '');

  // Pass through directly if not a crawler, or if requesting static assets / APIs
  if (!isSocialCrawler || path.includes('.') || path.startsWith('api/') || path.startsWith('assets/')) {
    return next();
  }

  const reservedPaths = [
    'dashboard', 'pos', 'inventory', 'orders', 'more', 'setup',
    'superadmin', 'merchant', 'notifications', 'prices', 'offers',
    'combos', 'customers', 'caja', 'facturacion', 'invoicing', 'shifts',
    'portal', 'explorar', 'redes-sociales', 'feed', 'mapa', 'carreras', 'tu-viaje', 'profile'
  ];

  let slug = path;
  if (slug.startsWith('c/')) slug = slug.replace(/^c\//, '');
  if (slug.startsWith('tienda/')) slug = slug.replace(/^tienda\//, '');
  if (slug.startsWith('vitrina/')) slug = slug.replace(/^vitrina\//, '');
  if (slug.startsWith('store/')) slug = slug.replace(/^store\//, '');

  const response = await next();

  if (slug && !reservedPaths.includes(slug.toLowerCase())) {
    try {
      let html = await response.text();
      let storeName = slug
        .replace(/[-_]/g, ' ')
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
      let storeLogo = '';
      let storeCategory = 'Catálogo & Vitrina Oficial';
      let workspaceId = null;

      const supabaseUrl = 'https://iafhbrjeterrhtpctwqb.supabase.co';
      const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImlhZmhicmpldGVycmh0cGN0d3FiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc3NzY5OTAsImV4cCI6MjEwMzM1Mjk5MH0.BM5lcBTAIYP2n1EYg1G-xKoWTEYQRF6nSjcQJL8-Klw';

      try {
        const cleanSlug = encodeURIComponent(slug.toLowerCase().trim());
        const sbRes = await fetch(`${supabaseUrl}/rest/v1/workspaces?store_slug=ilike.${cleanSlug}&select=id,name,config`, {
          headers: {
            'apikey': supabaseAnonKey,
            'Authorization': `Bearer ${supabaseAnonKey}`
          }
        });
        if (sbRes.ok) {
          const rows = await sbRes.json();
          if (rows && rows.length > 0) {
            const ws = rows[0];
            workspaceId = ws.id;
            if (ws.name) storeName = ws.name;
            const cfg = typeof ws.config === 'string' ? JSON.parse(ws.config || '{}') : (ws.config || {});
            storeLogo = resolveOgUrl(cfg.logoUrl || cfg.storefront?.logoUrl || cfg.heroUrl || cfg.coverUrl || '');
            if (cfg.business_type) storeCategory = cfg.business_type;
          }
        }
      } catch {}

      let title = `${storeName} — ${storeCategory}`;
      let description = `Explora los precios, stock real y haz tu pedido directo en la vitrina oficial de ${storeName} en AxonMarket.`;
      let ogBanner = storeLogo || 'https://axonmarket.vip/AxonMarket-logo.png';
      let canonicalUrl = `https://axonmarket.vip/${slug}`;

      // Si viene un producto compartido (?producto=ID), usar su foto, nombre y precio en la vista previa
      const productId = url.searchParams.get('producto');
      if (productId) {
        canonicalUrl = `https://axonmarket.vip/${slug}?producto=${encodeURIComponent(productId)}`;
        try {
          const prodUrl = `${supabaseUrl}/rest/v1/ecommerce_products?id=eq.${encodeURIComponent(productId)}&select=name,price,discount_price,is_offer,image_url`;
          const prodRes = await fetch(prodUrl, {
            headers: {
              'apikey': supabaseAnonKey,
              'Authorization': `Bearer ${supabaseAnonKey}`
            }
          });
          if (prodRes.ok) {
            const prodRows = await prodRes.json();
            if (prodRows && prodRows.length > 0) {
              const p = prodRows[0];
              const priceVal = Boolean(p.is_offer) ? Number(p.discount_price || p.price) : Number(p.price);
              title = `${p.name} ($${priceVal.toFixed(2)}) — ${storeName}`;
              description = `${storeName} · ${storeCategory}. Compra directo en la vitrina oficial de ${storeName} en AxonMarket.`;
              const pImg = resolveOgUrl(p.image_url);
              if (pImg) ogBanner = pImg;
            }
          }
        } catch {}
      }

      const safeTitle = escapeHtmlAttr(title);
      const safeDesc = escapeHtmlAttr(description);
      const safeStore = escapeHtmlAttr(storeName);
      const safeOgBanner = escapeHtmlAttr(ogBanner);
      const safeUrl = escapeHtmlAttr(canonicalUrl);

      html = html
        .replace(/<title>.*?<\/title>/gi, `<title>${safeTitle}</title>`)
        .replace(/<meta property="og:site_name"[^>]*>/gi, `<meta property="og:site_name" content="${safeStore} · AxonMarket" />`)
        .replace(/<meta property="og:title"[^>]*>/gi, `<meta property="og:title" content="${safeTitle}" />`)
        .replace(/<meta property="og:description"[^>]*>/gi, `<meta property="og:description" content="${safeDesc}" />`)
        .replace(/<meta property="og:url"[^>]*>/gi, `<meta property="og:url" content="${safeUrl}" />`)
        .replace(/<meta property="og:image"[^>]*>/gi, `<meta property="og:image" content="${safeOgBanner}" />`)
        .replace(/<meta property="og:image:secure_url"[^>]*>/gi, `<meta property="og:image:secure_url" content="${safeOgBanner}" />`)
        .replace(/<meta property="og:image:alt"[^>]*>/gi, `<meta property="og:image:alt" content="${safeTitle}" />`)
        .replace(/<meta name="twitter:title"[^>]*>/gi, `<meta name="twitter:title" content="${safeTitle}" />`)
        .replace(/<meta name="twitter:description"[^>]*>/gi, `<meta name="twitter:description" content="${safeDesc}" />`)
        .replace(/<meta name="twitter:image"[^>]*>/gi, `<meta name="twitter:image" content="${safeOgBanner}" />`);

      return new Response(html, {
        status: response.status,
        headers: {
          ...Object.fromEntries(response.headers),
          'content-type': 'text/html; charset=utf-8'
        }
      });
    } catch (e) {
      console.warn('Error rewriting crawler response:', e);
    }
  }

  return response;
}
