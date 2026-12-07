import type { Coordinates, SearchSuggestion } from './types'

const MAPBOX_BASE = 'https://api.mapbox.com'

async function ensureOk(response: Response, operation: string) {
  if (!response.ok) {
    let detail = ''
    try {
      const body = await response.json()
      detail = body.message || body.code || ''
    } catch {
      // Keep the HTTP status when the service response is not JSON.
    }
    throw new Error(detail
      ? `${operation} — Mapbox ${response.status}: ${detail}`
      : `${operation} — Mapbox respondeu com erro (${response.status}).`)
  }
}

export async function suggestLocations(
  query: string,
  token: string,
  signal?: AbortSignal,
): Promise<SearchSuggestion[]> {
  const params = new URLSearchParams({
    q: query,
    access_token: token,
    language: 'pt-BR',
    country: 'BR',
    autocomplete: 'true',
    proximity: '-38.526,-3.732',
    types: 'address,street,place,locality,neighborhood',
    limit: '5',
  })
  const response = await fetch(`${MAPBOX_BASE}/search/geocode/v6/forward?${params}`, { signal })
  await ensureOk(response, 'Busca de endereço')
  const data = await response.json()
  return (data.features ?? []).flatMap((feature: any) => {
    const coordinates = feature.geometry?.coordinates
    if (!coordinates || coordinates.length < 2) return []
    const properties = feature.properties ?? {}
    return [{
      id: properties.mapbox_id ?? properties.full_address ?? properties.name ?? query,
      label: properties.full_address || [properties.name, properties.place_formatted].filter(Boolean).join(', '),
      coordinates: [coordinates[0], coordinates[1]] as Coordinates,
    }]
  })
}

export async function geocodeAddress(label: string, token: string): Promise<Coordinates> {
  const params = new URLSearchParams({
    q: label,
    access_token: token,
    language: 'pt-BR',
    country: 'BR',
    proximity: '-38.526,-3.732',
    limit: '1',
  })
  const response = await fetch(`${MAPBOX_BASE}/search/geocode/v6/forward?${params}`)
  await ensureOk(response, 'Geocodificação')
  const data = await response.json()
  const coordinates = data.features?.[0]?.geometry?.coordinates
  if (!coordinates || coordinates.length < 2) throw new Error(`Endereço não encontrado: ${label}`)
  return [coordinates[0], coordinates[1]]
}

export async function requestDrivingRoute(
  origin: Coordinates,
  destination: Coordinates,
  token: string,
) {
  const coordinates = `${origin[0]},${origin[1]};${destination[0]},${destination[1]}`
  const params = new URLSearchParams({
    access_token: token,
    geometries: 'geojson',
    overview: 'full',
    steps: 'false',
    alternatives: 'false',
    depart_at: 'now',
  })
  const response = await fetch(`${MAPBOX_BASE}/directions/v5/mapbox/driving-traffic/${coordinates}?${params}`)
  await ensureOk(response, 'Cálculo de rota')
  const data = await response.json()
  const route = data.routes?.[0]
  if (!route) throw new Error('O Mapbox não encontrou uma rota para esses endereços.')
  return route as {
    distance: number
    duration: number
    duration_typical?: number
    geometry: GeoJSON.LineString
  }
}

export function formatDuration(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60))
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  if (hours === 0) return `${minutes} min`
  return remainingMinutes ? `${hours} h ${remainingMinutes} min` : `${hours} h`
}

export function formatDistance(meters: number) {
  return meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`
}

export function durationRating(seconds: number) {
  const minutes = seconds / 60
  return minutes > 30 ? 'bad' : minutes < 15 ? 'good' : 'normal'
}

export function speedRating(speed: number) {
  return speed < 20 ? 'bad' : speed > 40 ? 'good' : 'normal'
}

