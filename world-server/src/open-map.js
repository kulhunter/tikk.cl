const MAX_AREA_DEGREES = 0.025;
const MAX_ELEMENTS = 1500;

export function parseBBox(value) {
  if (typeof value !== "string") return null;
  const parts = value.split(",").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isFinite(n))) return null;
  const [south, west, north, east] = parts;
  if (south < -85 || north > 85 || south >= north || west < -180 || east > 180 || west >= east) return null;
  if ((north - south) * (east - west) > MAX_AREA_DEGREES) return null;
  return { south, west, north, east };
}

export function buildOverpassQuery(bbox) {
  const box = [bbox.south, bbox.west, bbox.north, bbox.east].join(",");
  return `[out:json][timeout:20];(way["building"](${box});way["highway"](${box});node["amenity"](${box});node["tourism"](${box});node["historic"](${box});way["leisure"](${box});way["natural"~"water|wood|scrub"](${box}););out center geom ${MAX_ELEMENTS};`;
}

export async function getOpenMap(request, origin, corsHeaders) {
  const url = new URL(request.url);
  const bbox = parseBBox(url.searchParams.get("bbox"));
  if (!bbox) return Response.json({ error: "bbox inválido o demasiado grande. Formato: sur,oeste,norte,este; máximo 0.025 grados cuadrados." }, { status: 400, headers: corsHeaders(origin) });
  const cacheUrl = new URL("https://tikk-map-cache.invalid/api/map?bbox=" + [bbox.south,bbox.west,bbox.north,bbox.east].join(","));
  const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
  const cache = caches.default;
  const cached = await cache.match(cacheKey);
  if (cached) {
    const response = new Response(cached.body, cached);
    response.headers.set("Access-Control-Allow-Origin", origin);
    response.headers.set("Vary", "Origin");
    response.headers.set("X-Tikk-Map-Cache", "HIT");
    return response;
  }
  const query = buildOverpassQuery(bbox);
  const upstream = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "Tikk Aventura/1.0 (+https://tikk.cl)" },
    body: "data=" + encodeURIComponent(query),
    signal: AbortSignal.timeout(25000)
  });
  if (!upstream.ok) return Response.json({ error: "El servicio de mapas está temporalmente ocupado.", provider: "OpenStreetMap/Overpass", status: upstream.status }, { status: 502, headers: corsHeaders(origin) });
  const data = await upstream.json();
  const elements = Array.isArray(data.elements) ? data.elements.slice(0, MAX_ELEMENTS) : [];
  const payload = { source: "© OpenStreetMap contributors", license: "ODbL-1.0", attribution: "© OpenStreetMap contributors", bbox, count: elements.length, elements, fetchedAt: new Date().toISOString() };
  const response = Response.json(payload, { headers: { ...corsHeaders(origin), "Cache-Control": "public, max-age=3600", "X-Tikk-Map-Cache": "MISS" } });
  await cache.put(cacheKey, response.clone());
  return response;
}
