import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Compass,
  Crosshair,
  FileDown,
  Heart,
  Loader2,
  MapPin,
  Search,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { MapView } from "@/components/MapView";
import { BusinessCard } from "@/components/BusinessCard";
import { SEGMENTS, getSegment } from "@/lib/segments";
import {
  geocodeCity,
  reverseGeocode,
  searchBusinesses,
  searchCities,
  type Business,
  type CitySuggestion,
  type GeoPoint,
} from "@/lib/osm";
import { getFavorites } from "@/lib/favorites";
import { exportToPDF, exportToWhatsApp } from "@/lib/export";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  component: App,
  head: () => ({
    meta: [
      { title: "Rota Comercial Inteligente — Encontre clientes em qualquer cidade" },
      {
        name: "description",
        content:
          "Encontre lojas, mercados, agropecuárias e clientes para visitar em qualquer cidade. Rotas, mapa, favoritos e exportação para representantes comerciais.",
      },
    ],
  }),
});

type Tab = "buscar" | "mapa" | "favoritos";

function App() {
  const [city, setCity] = useState("");
  const [segmentId, setSegmentId] = useState<string>("calcados");
  const [center, setCenter] = useState<GeoPoint | null>(null);
  const [centerLabel, setCenterLabel] = useState<string>("");
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("buscar");
  const [favorites, setFavorites] = useState<Business[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [suggestions, setSuggestions] = useState<CitySuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [wholeCity, setWholeCity] = useState(true);
  const [onlyWithAddress, setOnlyWithAddress] = useState(false);
  const [radiusKm, setRadiusKm] = useState(25);

  useEffect(() => {
    const q = city.trim();
    if (q.length < 2 || !showSuggestions) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    setSuggestLoading(true);
    const t = setTimeout(async () => {
      const list = await searchCities(q, 6);
      if (!cancelled) {
        setSuggestions(list);
        setSuggestLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setSuggestLoading(false);
    };
  }, [city, showSuggestions]);

  function pickSuggestion(s: CitySuggestion) {
    setCity(s.displayName);
    setCenter({ lat: s.lat, lon: s.lon, displayName: s.displayName });
    setCenterLabel(s.displayName);
    setShowSuggestions(false);
    setSuggestions([]);
    handleSearch({ useCenter: { lat: s.lat, lon: s.lon, displayName: s.displayName } });
  }

  const segment = getSegment(segmentId)!;

  useEffect(() => {
    setFavorites(getFavorites());
    const handler = () => setFavorites(getFavorites());
    window.addEventListener("favorites-changed", handler);
    return () => window.removeEventListener("favorites-changed", handler);
  }, []);

  const related = useMemo(
    () => segment.related.map((id) => getSegment(id)!).filter(Boolean),
    [segment]
  );

  async function handleSearch(opts?: { useCenter?: GeoPoint; useSegmentId?: string; useCityQuery?: string }) {
    setError(null);
    setLoading(true);
    setHasSearched(true);
    try {
      let pt = opts?.useCenter ?? center;
      if (!pt) {
        if (!city.trim()) {
          setError("Informe uma cidade ou use sua localização atual.");
          setLoading(false);
          return;
        }
        const geo = await geocodeCity(city);
        if (!geo) {
          setError("Não encontramos essa cidade. Tente ser mais específico.");
          setLoading(false);
          return;
        }
        pt = geo;
        setCenter(geo);
        setCenterLabel(geo.displayName ?? city);
      }
      const seg = getSegment(opts?.useSegmentId ?? segmentId)!;
      if (opts?.useSegmentId) setSegmentId(opts.useSegmentId);
      const cityQ = opts?.useCityQuery ?? (wholeCity ? (city.trim() || centerLabel || undefined) : undefined);
      const list = await searchBusinesses(pt, seg, {
        radiusKm,
        cityQuery: cityQ,
        onlyWithAddress,
      });
      setBusinesses(list);
      if (list.length === 0) {
        setError("Nenhum cliente encontrado nesse raio. Tente outro segmento ou cidade maior.");
      }
    } catch (e) {
      console.error(e);
      setError("Falha ao buscar dados. Tente novamente em instantes.");
    } finally {
      setLoading(false);
    }
  }

  async function handleUseLocation() {
    if (!navigator.geolocation) {
      setError("Geolocalização não disponível neste dispositivo.");
      return;
    }
    setGeoLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const pt: GeoPoint = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        };
        setCenter(pt);
        const rev = await reverseGeocode(pt.lat, pt.lon);
        const cityName = rev?.cityQuery ?? rev?.displayName ?? "Sua localização";
        setCenterLabel(cityName);
        setCity(rev?.city ? [rev.city, rev.state].filter(Boolean).join(", ") : "");
        setGeoLoading(false);
        await handleSearch({
          useCenter: { ...pt, displayName: cityName },
          useCityQuery: rev?.cityQuery,
        });
      },
      () => {
        setError("Não conseguimos acessar sua localização.");
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const exportTitle = `${segment.label} • ${centerLabel || city || "Região"} • ${businesses.length} resultado(s)`;

  return (
    <div className="min-h-screen bg-background pb-24">
      {/* Hero header */}
      <header className="relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-30"
          style={{ background: "var(--gradient-hero)" }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background" />
        <div className="relative mx-auto max-w-3xl px-4 pb-6 pt-8">
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-primary">
            <Compass className="h-3.5 w-3.5" /> Rota Comercial Inteligente
          </div>
          <h1 className="mt-2 font-display text-3xl font-bold leading-[1.05] sm:text-4xl">
            Encontre <span className="text-primary">clientes reais</span> para visitar em qualquer cidade.
          </h1>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground">
            Informe a cidade e o segmento. Mostramos empresas próximas, no mapa,
            ordenadas por distância — pronto para sua próxima visita.
          </p>
        </div>
      </header>

      {/* Search panel */}
      <section className="mx-auto max-w-3xl px-4">
        <div className="rounded-3xl border bg-card p-4 shadow-[var(--shadow-card)]">
          <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Cidade ou endereço
          </label>
          <div className="mt-1.5 flex gap-2">
            <div className="relative flex-1">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={city}
                onChange={(e) => {
                  setCity(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setShowSuggestions(false);
                    handleSearch();
                  }
                }}
                placeholder="Ex: Caxias do Sul, RS"
                className="w-full rounded-xl border bg-input py-3 pl-9 pr-3 text-sm font-medium placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                autoComplete="off"
              />
              {showSuggestions && (suggestions.length > 0 || suggestLoading) && (
                <ul className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-auto rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg">
                  {suggestLoading && suggestions.length === 0 && (
                    <li className="px-3 py-2 text-xs text-muted-foreground">Buscando cidades…</li>
                  )}
                  {suggestions.map((s, i) => (
                    <li key={`${s.lat},${s.lon},${i}`}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          pickSuggestion(s);
                        }}
                        className="flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                        <span className="line-clamp-2">{s.displayName}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              onClick={handleUseLocation}
              disabled={geoLoading}
              className="inline-flex items-center justify-center rounded-xl border bg-secondary px-3 text-secondary-foreground transition hover:bg-secondary/80 disabled:opacity-50"
              aria-label="Usar minha localização"
              title="Usar minha localização"
            >
              {geoLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Crosshair className="h-5 w-5" />}
            </button>
          </div>

          <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Segmento de mercado
          </label>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {SEGMENTS.map((s) => (
              <button
                key={s.id}
                onClick={() => setSegmentId(s.id)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  segmentId === s.id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-secondary text-secondary-foreground hover:border-primary/40"
                )}
              >
                <span className="mr-1">{s.emoji}</span>
                {s.label}
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2 rounded-2xl border border-border/60 bg-secondary/30 p-3">
            <label className="flex items-center justify-between gap-2 text-xs font-medium">
              <span>Buscar em toda a cidade</span>
              <input
                type="checkbox"
                checked={wholeCity}
                onChange={(e) => setWholeCity(e.target.checked)}
                className="h-4 w-4 accent-[oklch(0.78_0.17_70)]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs font-medium">
              <span>Só com endereço cadastrado</span>
              <input
                type="checkbox"
                checked={onlyWithAddress}
                onChange={(e) => setOnlyWithAddress(e.target.checked)}
                className="h-4 w-4 accent-[oklch(0.78_0.17_70)]"
              />
            </label>
            {!wholeCity && (
              <label className="flex items-center justify-between gap-2 text-xs font-medium">
                <span>Raio: <strong>{radiusKm} km</strong></span>
                <input
                  type="range"
                  min={2}
                  max={100}
                  step={1}
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(parseInt(e.target.value, 10))}
                  className="w-1/2"
                />
              </label>
            )}
          </div>

          <button
            onClick={() => handleSearch()}
            disabled={loading}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3.5 font-display text-sm font-bold text-primary-foreground shadow-[var(--shadow-glow)] transition hover:brightness-110 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            {loading ? "Buscando…" : "Buscar clientes na região"}
          </button>

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive-foreground">
              <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </section>

      {/* Tabs */}
      {hasSearched && (
        <section className="mx-auto mt-5 max-w-3xl px-4">
          <div className="grid grid-cols-3 gap-1 rounded-xl border bg-card p-1">
            {([
              ["buscar", `Lista (${businesses.length})`],
              ["mapa", "Mapa"],
              ["favoritos", `Favoritos (${favorites.length})`],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-lg px-3 py-2 text-xs font-semibold transition",
                  tab === key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Content */}
      <main className="mx-auto mt-4 max-w-3xl px-4">
        {tab === "buscar" && hasSearched && (
          <>
            {centerLabel && (
              <p className="mb-3 text-xs text-muted-foreground">
                Resultados próximos a{" "}
                <span className="font-medium text-foreground">{centerLabel}</span>
              </p>
            )}

            {related.length > 0 && businesses.length > 0 && (
              <div className="mb-3 rounded-2xl border border-accent/30 bg-accent/5 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-accent">
                  <Sparkles className="h-3.5 w-3.5" />
                  Segmentos relacionados sugeridos
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {related.map((r) => (
                    <button
                      key={r.id}
                      onClick={() =>
                        handleSearch({ useCenter: center ?? undefined, useSegmentId: r.id })
                      }
                      className="rounded-full border border-accent/30 bg-card px-3 py-1 text-xs font-medium hover:border-accent"
                    >
                      {r.emoji} {r.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {businesses.length > 0 && (
              <div className="mb-3 flex gap-2">
                <button
                  onClick={() => exportToPDF(businesses, exportTitle)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border bg-secondary px-3 py-2 text-xs font-semibold hover:bg-secondary/80"
                >
                  <FileDown className="h-3.5 w-3.5" /> Exportar PDF
                </button>
                <button
                  onClick={() => exportToWhatsApp(businesses, exportTitle)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border bg-secondary px-3 py-2 text-xs font-semibold hover:bg-secondary/80"
                >
                  <Send className="h-3.5 w-3.5" /> Enviar via WhatsApp
                </button>
              </div>
            )}

            <div className="space-y-3">
              {businesses.map((b, i) => (
                <BusinessCard
                  key={b.id}
                  business={b}
                  index={i}
                  active={activeId === b.id}
                  fallbackOrigin={center}
                  onClick={() => {
                    setActiveId(b.id);
                    setTab("mapa");
                  }}
                />
              ))}
            </div>
          </>
        )}

        {tab === "mapa" && (
          <div className="overflow-hidden rounded-3xl border shadow-[var(--shadow-card)]">
            <div className="h-[60vh] min-h-[420px] w-full">
              <MapView
                center={center}
                businesses={businesses}
                activeId={activeId}
                onMarkerClick={(id) => setActiveId(id)}
              />
            </div>
          </div>
        )}

        {tab === "favoritos" && (
          <>
            {favorites.length === 0 ? (
              <div className="rounded-3xl border bg-card p-8 text-center">
                <Heart className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="mt-2 font-display text-lg font-semibold">Nenhum favorito ainda</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Toque no coração em qualquer cliente para salvá-lo aqui.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex gap-2">
                  <button
                    onClick={() => exportToPDF(favorites, `Favoritos • ${favorites.length} cliente(s)`)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border bg-secondary px-3 py-2 text-xs font-semibold hover:bg-secondary/80"
                  >
                    <FileDown className="h-3.5 w-3.5" /> Exportar PDF
                  </button>
                  <button
                    onClick={() => exportToWhatsApp(favorites, `Favoritos • ${favorites.length} cliente(s)`)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border bg-secondary px-3 py-2 text-xs font-semibold hover:bg-secondary/80"
                  >
                    <Send className="h-3.5 w-3.5" /> Enviar via WhatsApp
                  </button>
                </div>
                <div className="space-y-3">
                  {favorites.map((b, i) => (
                    <BusinessCard key={b.id} business={b} index={i} fallbackOrigin={center} />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {!hasSearched && (
          <div className="rounded-3xl border border-dashed bg-card/50 p-8 text-center">
            <div
              className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{ background: "var(--gradient-hero)" }}
            >
              <Search className="h-6 w-6 text-primary-foreground" />
            </div>
            <p className="mt-3 font-display text-lg font-semibold">
              Pronto para sair em rota?
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Defina cidade e segmento acima e toque em <strong>Buscar clientes</strong>.
            </p>
          </div>
        )}
      </main>

      <footer className="mx-auto mt-10 max-w-3xl px-4 text-center text-[11px] text-muted-foreground">
        Dados de empresas via OpenStreetMap • Mapa CARTO Dark Matter • 100% gratuito
      </footer>
    </div>
  );
}
