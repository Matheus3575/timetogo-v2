import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import mapboxgl, { type Map as MapboxMap, type Marker } from 'mapbox-gl'
import {
  Alert,
  Button,
  Card,
  CardActionArea,
  CardActions,
  CardContent,
  Chip,
  CssBaseline,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Paper,
  TextField,
  ThemeProvider,
  createTheme,
} from '@mui/material'
import {
  ArrowDownUp,
  ArrowLeft,
  ArrowRight,
  Clock3,
  History,
  LoaderCircle,
  MapPin,
  Moon,
  Navigation,
  Plus,
  Route as RouteIcon,
  Search,
  Share2,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { durationRating, formatDistance, formatDuration, geocodeAddress, requestDrivingRoute, speedRating, suggestLocations } from './mapbox'
import type { Coordinates, HistoryEntry, LocationValue, SavedRoute, SearchSuggestion } from './types'

const TOKEN = import.meta.env.VITE_MAPBOX_ACCESS_TOKEN?.trim() ?? ''
const FORTALEZA: Coordinates = [-38.526, -3.732]
const HISTORY_KEY = 'time-to-go.routes.v1'
const LIGHT_STYLE = 'mapbox://styles/mapbox/streets-v12'
const DARK_STYLE = 'mapbox://styles/mapbox/dark-v11'

const examples = [
  { origin: 'Av. Gen. Osório de Paiva, 3957 - Parangaba, Fortaleza - CE', destination: 'Av. Gen. Osório de Paiva, 2337 - Parangaba, Fortaleza - CE', title: 'Osório de Paiva' },
  { origin: 'Av. Alberto Craveiro, 151 - Dias Macedo, Fortaleza - CE', destination: 'Av. Governador Raul Barbosa, 7239 - Aerolândia, Fortaleza - CE', title: 'Alberto Craveiro → Raul Barbosa' },
  { origin: 'Rua Mestre Rosa, 238 - José Bonifácio, Fortaleza - CE', destination: 'Av. Aguanambi, 221 - José Bonifácio, Fortaleza - CE', title: 'Mestre Rosa → Aguanambi' },
]

function readHistory(): HistoryEntry[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.flatMap((item): HistoryEntry[] => {
      if (!item || typeof item.origin !== 'string' || typeof item.destination !== 'string') return []
      return [{
        id: typeof item.id === 'string' ? item.id : `${Date.now()}-${Math.random()}`,
        origin: item.origin,
        destination: item.destination,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      }]
    })
  } catch {
    return []
  }
}

type LocationInputProps = {
  id: string
  label: string
  value: LocationValue
  token: string
  onChange: (value: LocationValue) => void
  onError: (message: string) => void
}

function LocationInput({ id, label, value, token, onChange, onError }: LocationInputProps) {
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const requestRef = useRef<AbortController | null>(null)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => () => {
    window.clearTimeout(timerRef.current)
    requestRef.current?.abort()
  }, [])

  function change(next: string) {
    onChange({ label: next })
    setSuggestions([])
    setOpen(true)
    window.clearTimeout(timerRef.current)
    requestRef.current?.abort()
    if (!token || next.trim().length < 3) return
    timerRef.current = window.setTimeout(async () => {
      const controller = new AbortController()
      requestRef.current = controller
      try {
        setSuggestions(await suggestLocations(next.trim(), token, controller.signal))
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        onError(error instanceof Error ? error.message : 'Não foi possível buscar sugestões de endereço agora.')
      }
    }, 280)
  }

  function select(suggestion: SearchSuggestion) {
    setOpen(false)
    setSuggestions([])
    onChange({ label: suggestion.label, coordinates: suggestion.coordinates, query: value.query ?? value.label })
  }

  return <div className="location-field">
    <label htmlFor={id}>{label}</label>
    <div className="location-input-shell">
      <TextField
        id={id}
        className="location-text-field"
        variant="outlined"
        size="small"
        fullWidth
        value={value.label}
        placeholder={label === 'Origem' ? 'De onde você vai sair?' : 'Para onde vamos?'}
        onChange={(event) => change(event.target.value)}
        onFocus={() => suggestions.length > 0 && setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        slotProps={{
          htmlInput: { autoComplete: 'off' },
          input: {
            startAdornment: <InputAdornment position="start"><MapPin size={16} /></InputAdornment>,
            endAdornment: value.label ? <InputAdornment position="end"><IconButton className="clear-input" size="small" aria-label={`Limpar ${label.toLowerCase()}`} onClick={() => { change(''); setSuggestions([]) }}><X size={15} /></IconButton></InputAdornment> : undefined,
          },
        }}
      />
      {open && suggestions.length > 0 && <Paper component="ul" elevation={7} className="suggestions" role="listbox">
        {suggestions.map((suggestion) => <li key={suggestion.id}>
          <Button className="suggestion-option" type="button" role="option" fullWidth onMouseDown={(event) => event.preventDefault()} onClick={() => select(suggestion)}>
            <span className="suggestion-pin"><MapPin size={15} /></span>
            <span><strong>{suggestion.label.split(',')[0]}</strong><small>{suggestion.label}</small></span>
          </Button>
        </li>)}
      </Paper>}
    </div>
  </div>
}

function App() {
  const mapContainer = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapboxMap | null>(null)
  const endpointMarkers = useRef<Marker[]>([])
  const didLoadUrl = useRef(false)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('time-to-go.theme') === 'dark' ? 'dark' : 'light')
  const mapThemeRef = useRef(theme)
  const [mapReady, setMapReady] = useState(false)
  const [styleReady, setStyleReady] = useState(false)
  const [routePanelOpen, setRoutePanelOpen] = useState(true)
  const routePanelOpenRef = useRef(routePanelOpen)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [origin, setOrigin] = useState<LocationValue>({ label: '' })
  const [destination, setDestination] = useState<LocationValue>({ label: '' })
  const [routes, setRoutes] = useState<SavedRoute[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>(readHistory)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [selectedRoute, setSelectedRoute] = useState<string | null>(null)
  const muiTheme = useMemo(() => createTheme({
    palette: {
      mode: theme,
      primary: { main: '#2676ef' },
      success: { main: '#16865c' },
      error: { main: '#c44943' },
      background: theme === 'dark' ? { default: '#15191f', paper: '#20262e' } : { default: '#f4f6f8', paper: '#ffffff' },
    },
    typography: { fontFamily: "'DM Sans', sans-serif", button: { textTransform: 'none', fontWeight: 700 } },
    shape: { borderRadius: 10 },
    components: {
      MuiButton: { styleOverrides: { root: { boxShadow: 'none', minWidth: 0 } } },
      MuiCard: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiDialog: { styleOverrides: { paper: { backgroundImage: 'none' } } },
    },
  }), [theme])

  useEffect(() => {
    localStorage.setItem('time-to-go.theme', theme)
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#15191f' : '#f4f6f8')
  }, [theme])

  useEffect(() => {
    routePanelOpenRef.current = routePanelOpen
  }, [routePanelOpen])

  useEffect(() => {
    if (!TOKEN || !mapContainer.current || mapRef.current) return
    mapboxgl.accessToken = TOKEN
    const map = new mapboxgl.Map({
      container: mapContainer.current,
      style: theme === 'dark' ? DARK_STYLE : LIGHT_STYLE,
      center: FORTALEZA,
      zoom: 12,
      attributionControl: true,
    })
    mapRef.current = map
    map.addControl(new mapboxgl.NavigationControl({ showCompass: true }), 'bottom-left')
    map.on('load', () => {
      setMapReady(true)
      setStyleReady(true)
    })
    map.on('error', (event) => {
      if (!mapReady) {
        setError(event.error?.message || 'Falha ao carregar o mapa. Confira o token do Mapbox.')
        setMapReady(true)
      }
    })
    return () => {
      endpointMarkers.current.forEach((marker) => marker.remove())
      endpointMarkers.current = []
      map.remove()
      mapRef.current = null
    }
    // Map is created once; style changes are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(TOKEN)])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || mapThemeRef.current === theme) return
    mapThemeRef.current = theme
    setStyleReady(false)
    map.once('style.load', () => setStyleReady(true))
    map.setStyle(theme === 'dark' ? DARK_STYLE : LIGHT_STYLE)
  }, [theme, mapReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady) return
    const layers = map.getStyle()?.layers ?? []
    layers.forEach((layer) => {
      const sourceLayer = 'source-layer' in layer ? layer['source-layer'] : undefined
      if (layer.id.includes('poi') || sourceLayer === 'poi_label') {
        map.setLayoutProperty(layer.id, 'visibility', 'none')
      }
    })
    if (!map.getSource('active-routes')) {
      map.addSource('active-routes', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      map.addLayer({
        id: 'active-routes-line',
        type: 'line',
        source: 'active-routes',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 6, 4], 'line-opacity': 0.92 },
      })
    }
    const collection: GeoJSON.FeatureCollection<GeoJSON.LineString> = {
      type: 'FeatureCollection',
      features: routes.map((route, index) => ({
        type: 'Feature',
        geometry: route.geometry,
        properties: { id: route.id, selected: route.id === selectedRoute || (!selectedRoute && index === 0), color: route.id === selectedRoute || (!selectedRoute && index === 0) ? '#2478f2' : '#58a2ff' },
      })),
    }
    const source = map.getSource('active-routes') as mapboxgl.GeoJSONSource | undefined
    source?.setData(collection)
    endpointMarkers.current.forEach((marker) => marker.remove())
    endpointMarkers.current = []
    routes.forEach((route, index) => {
      const selected = route.id === selectedRoute || (!selectedRoute && index === 0)
      ;[
        { coordinates: route.originCoordinates, letter: 'A', label: 'Origem' },
        { coordinates: route.destinationCoordinates, letter: 'B', label: 'Destino' },
      ].forEach((point) => {
        const element = document.createElement('div')
        element.className = `route-marker${selected ? ' selected' : ''}`
        element.textContent = point.letter
        element.setAttribute('aria-label', `${point.label}: ${point.letter}`)
        endpointMarkers.current.push(new mapboxgl.Marker({ element, anchor: 'center' }).setLngLat(point.coordinates).addTo(map))
      })
    })
  }, [routes, selectedRoute, styleReady])

  const persistHistory = useCallback((next: HistoryEntry[]) => {
    setHistory(next)
    localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  }, [])

  const fitRoute = useCallback((route: SavedRoute) => {
    const map = mapRef.current
    if (!map) return
    const bounds = new mapboxgl.LngLatBounds(route.originCoordinates, route.originCoordinates)
    route.geometry.coordinates.forEach((coordinate) => bounds.extend(coordinate as Coordinates))
    bounds.extend(route.destinationCoordinates)
    const mobile = window.innerWidth <= 680
    map.fitBounds(bounds, {
      padding: mobile
        ? { top: 64, right: 44, bottom: Math.min(window.innerHeight * 0.58, 440), left: 44 }
        : { top: 80, right: routePanelOpenRef.current ? 460 : 80, bottom: 80, left: 80 },
      maxZoom: 15,
      duration: 900,
    })
  }, [])

  const addRoute = useCallback(async (originValue: LocationValue, destinationValue: LocationValue, saveToHistory = true) => {
    setError('')
    setNotice('')
    if (!TOKEN) {
      setError('Configure o VITE_MAPBOX_ACCESS_TOKEN no arquivo .env.local para usar o mapa.')
      return
    }
    if (!originValue.label.trim() || !destinationValue.label.trim()) {
      setError('Preencha os endereços de origem e destino.')
      return
    }
    setBusy(true)
    try {
      const [from, to] = await Promise.all([
        originValue.coordinates ? Promise.resolve(originValue.coordinates) : geocodeAddress(originValue.label.trim(), TOKEN),
        destinationValue.coordinates ? Promise.resolve(destinationValue.coordinates) : geocodeAddress(destinationValue.label.trim(), TOKEN),
      ])
      const result = await requestDrivingRoute(from, to, TOKEN)
      const speedKmh = result.duration > 0 ? result.distance / 1000 / (result.duration / 3600) : 0
      const route: SavedRoute = {
        id: crypto.randomUUID?.() ?? `${Date.now()}`,
        origin: (originValue.query || originValue.label).trim(),
        destination: (destinationValue.query || destinationValue.label).trim(),
        distanceMeters: result.distance,
        durationSeconds: result.duration,
        typicalDurationSeconds: result.duration_typical,
        speedKmh,
        geometry: result.geometry,
        originCoordinates: from,
        destinationCoordinates: to,
        createdAt: new Date().toISOString(),
      }
      setRoutes((current) => [route, ...current])
      setSelectedRoute(route.id)
      setOrigin({ label: originValue.label.trim(), coordinates: from, query: route.origin })
      setDestination({ label: destinationValue.label.trim(), coordinates: to, query: route.destination })
      if (saveToHistory) {
        persistHistory([{ id: route.id, origin: route.origin, destination: route.destination, createdAt: route.createdAt }, ...history])
      }
      setNotice('Rota adicionada e salva no seu histórico.')
      window.history.replaceState({}, '', `${window.location.pathname}?inicio=${encodeURIComponent(route.origin)}&fim=${encodeURIComponent(route.destination)}`)
      window.setTimeout(() => fitRoute(route), 80)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível calcular essa rota. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }, [fitRoute, history, persistHistory])

  useEffect(() => {
    if (!mapReady || didLoadUrl.current) return
    const params = new URLSearchParams(window.location.search)
    const start = params.get('inicio')
    const end = params.get('fim')
    if (!start || !end) return
    didLoadUrl.current = true
    const from = { label: start }
    const to = { label: end }
    setOrigin(from)
    setDestination(to)
    void addRoute(from, to, false)
  }, [mapReady, addRoute])

  function swapLocations() {
    setOrigin(destination)
    setDestination(origin)
  }

  function loadSavedRoute(route: HistoryEntry) {
    setHistoryOpen(false)
    const from = { label: route.origin, query: route.origin }
    const to = { label: route.destination, query: route.destination }
    setOrigin(from)
    setDestination(to)
    void addRoute(from, to, false)
  }

  function deleteSavedRoute(id: string) {
    persistHistory(history.filter((route) => route.id !== id))
    setRoutes(routes.filter((route) => route.id !== id))
  }

  function shareRoute(route: SavedRoute) {
    const url = new URL(window.location.href)
    url.searchParams.set('inicio', route.origin)
    url.searchParams.set('fim', route.destination)
    void navigator.clipboard?.writeText(url.toString()).then(() => setNotice('Link da rota copiado.')).catch(() => setNotice(url.toString()))
  }

  return <ThemeProvider theme={muiTheme}><CssBaseline /><main className={`app-shell ${theme}`}>
    <div className="map-stage">
      <div className="map-canvas" ref={mapContainer} aria-label="Mapa interativo de Fortaleza" />
      {!TOKEN && <div className="map-empty-state">
        <span className="empty-map-icon"><MapPin size={22} /></span>
        <strong>Seu mapa começa aqui</strong>
        <span>Adicione seu token Mapbox em <code>.env.local</code> para carregar o mapa.</span>
      </div>}
      {TOKEN && !mapReady && <div className="map-loading"><LoaderCircle className="spin" size={22} /> Carregando mapa…</div>}

      <div className="map-tools">
        <Button variant="contained" size="small" startIcon={<Navigation size={16} />} onClick={() => mapRef.current?.flyTo({ center: FORTALEZA, zoom: 12, duration: 800 })}>Centralizar em Fortaleza</Button>
      </div>

      <Paper component="aside" elevation={0} className={`route-panel ${routePanelOpen ? '' : 'collapsed'}`} aria-label="Planejar rota">
        {!routePanelOpen && (
          <IconButton className="expand-panel-button" title="Abrir painel de rotas" aria-label="Abrir painel de rotas" onClick={() => setRoutePanelOpen(true)}>
            <ArrowLeft size={20} />
          </IconButton>
        )}
        <header className="panel-topbar">
          <a className="brand" href="/" aria-label="Time to Go início">
            <span className="brand-mark"><RouteIcon size={20} strokeWidth={2.4} /></span>
            <span>time to <b>go</b></span>
          </a>
          <div className="panel-topbar-actions">
            <IconButton className="panel-action-btn history-btn" title="Histórico de rotas" aria-label="Abrir histórico" onClick={() => setHistoryOpen(true)}>
              <History size={18} />
              {history.length > 0 && <span className="history-badge">{history.length}</span>}
            </IconButton>
            <IconButton className="panel-action-btn" title={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'} aria-label="Alternar tema" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </IconButton>
            <IconButton className="panel-action-btn" title="Recolher painel" aria-label="Recolher painel" onClick={() => setRoutePanelOpen(false)}>
              <ArrowRight size={18} />
            </IconButton>
          </div>
        </header>

        <div className="panel-body">
          <div className="panel-heading">
            <h1>Pra onde vamos?</h1>
          </div>
          <form className="route-form" onSubmit={(event) => { event.preventDefault(); void addRoute(origin, destination) }}>
            <div className="fields-stack">
              <LocationInput id="origin" label="Origem" value={origin} token={TOKEN} onChange={setOrigin} onError={setError} />
              <div className="field-connector"><span /><IconButton title="Inverter origem e destino" aria-label="Inverter origem e destino" onClick={swapLocations}><ArrowDownUp size={16} /></IconButton><span /></div>
              <LocationInput id="destination" label="Destino" value={destination} token={TOKEN} onChange={setDestination} onError={setError} />
            </div>
            <Button className="primary-button" type="submit" variant="contained" disabled={busy}>
              {busy ? <LoaderCircle className="spin" size={18} /> : <Search size={18} />}
              {busy ? 'Calculando rota…' : 'Calcular rota'}
            </Button>
          </form>
          {error && <Alert className="route-alert" severity="error" onClose={() => setError('')}>{error}</Alert>}
          {notice && <Alert className="route-alert" severity="success" onClose={() => setNotice('')}>{notice}</Alert>}

          {routes.length > 0 && <div className="routes-results">
            <div className="section-heading"><span>Suas rotas</span><Chip className="count-pill" label={routes.length} size="small" color="primary" /></div>
            {routes.map((route) => <RouteCard key={route.id} route={route} selected={selectedRoute === route.id} onSelect={() => { setSelectedRoute(route.id); fitRoute(route) }} onShare={() => shareRoute(route)} onRemove={() => setRoutes(routes.filter((item) => item.id !== route.id))} />)}
          </div>}

          <div className="examples-section">
            <div className="section-heading"><span>Rotas populares</span></div>
            {examples.map((example) => <Button className="example-row" variant="text" fullWidth key={example.title} onClick={() => {
              const from = { label: example.origin }
              const to = { label: example.destination }
              setOrigin(from)
              setDestination(to)
              void addRoute(from, to)
            }}>
              <span className="example-icon"><RouteIcon size={17} /></span><span className="example-name">{example.title}</span><Plus size={17} className="example-plus" />
            </Button>)}
          </div>
        </div>
      </Paper>
    </div>

    <Dialog open={historyOpen} onClose={() => setHistoryOpen(false)} maxWidth="sm" fullWidth aria-labelledby="history-title" slotProps={{ backdrop: { className: 'modal-backdrop' }, paper: { className: 'history-modal' } }}>
        <div className="modal-header"><DialogTitle id="history-title" className="history-dialog-title">Histórico de rotas</DialogTitle><IconButton className="panel-action-btn" aria-label="Fechar histórico" onClick={() => setHistoryOpen(false)}><X size={20} /></IconButton></div>
        <DialogContent className="history-dialog-content">
        {history.length === 0 ? <div className="empty-history"><span><History size={24} /></span><strong>Nenhuma rota salva ainda</strong><p>As rotas que você calcular aparecem aqui.</p></div> : <div className="history-list">{history.map((route) => <div className="history-item" key={route.id}>
          <div className="history-route-icon"><RouteIcon size={18} /></div>
          <Button className="history-route" variant="text" onClick={() => loadSavedRoute(route)}><strong>{route.origin}</strong><span><span className="history-line" />{route.destination}</span><small>{new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(route.createdAt))}</small></Button>
          <IconButton className="delete-button" title="Excluir rota salva" aria-label="Excluir rota salva" onClick={() => deleteSavedRoute(route.id)}><Trash2 size={18} /></IconButton>
        </div>)}</div>}
        </DialogContent>
        <DialogActions className="modal-footer"><span>{history.length} {history.length === 1 ? 'rota salva' : 'rotas salvas'}</span><Button variant="contained" onClick={() => setHistoryOpen(false)}>Concluído</Button></DialogActions>
    </Dialog>
  </main></ThemeProvider>
}

function RouteCard({ route, selected, onSelect, onShare, onRemove }: { route: SavedRoute; selected: boolean; onSelect: () => void; onShare: () => void; onRemove: () => void }) {
  const durationClass = durationRating(route.durationSeconds)
  const speedClass = speedRating(route.speedKmh)
  return <Card className={`route-card ${selected ? 'selected' : ''}`} elevation={0}>
    <CardActionArea className="route-card-main" onClick={onSelect}>
      <CardContent className="route-card-content">
      <div className="route-points"><span className="point start" /><span className="point-line" /><span className="point end" /><div><b>{route.origin}</b><b>{route.destination}</b></div></div>
      <div className="route-metrics">
        <div><span>Distância</span><strong>{formatDistance(route.distanceMeters)}</strong></div>
        <div className={`metric-${durationClass}`}><span><Clock3 size={13} /> Duração</span><strong>{formatDuration(route.durationSeconds)}</strong></div>
        <div className={`metric-${speedClass}`}><span>Velocidade</span><strong>{route.speedKmh.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km/h</strong></div>
      </div>
      </CardContent>
    </CardActionArea>
    <CardActions className="route-card-actions">
      <IconButton title="Copiar link da rota" aria-label="Copiar link da rota" onClick={onShare}><Share2 size={16} /></IconButton>
      <IconButton title="Remover do mapa" aria-label="Remover do mapa" onClick={onRemove}><X size={16} /></IconButton>
    </CardActions>
  </Card>
}

export default App
