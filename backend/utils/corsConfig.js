/**
 * Dynamic CORS Origin Validator supporting localhost, LAN IPs,
 * Vercel/Render/Netlify deployments, and FRONTEND_URL environment overrides.
 */
const isAllowedOrigin = (origin) => {
  if (!origin) return true; // Mobile apps, curl, Postman, server-to-server

  const envOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  if (envOrigins.includes(origin)) return true;

  if (process.env.RAILWAY_PUBLIC_DOMAIN && origin === `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`) {
    return true;
  }

  // Local development & LAN testing across devices
  if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(origin)) {
    return true;
  }

  // Standard global cloud hosting domains (supports subdomains such as *.up.railway.app)
  if (/^https:\/\/[a-z0-9.-]+\.(vercel\.app|onrender\.com|netlify\.app|railway\.app)$/i.test(origin)) {
    return true;
  }

  return false;
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isAllowedOrigin(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`Origin ${origin} blocked by CORS policy`));
    }
  },
  credentials: true
};

module.exports = { isAllowedOrigin, corsOptions };
