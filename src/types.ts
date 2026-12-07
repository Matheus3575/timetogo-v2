export type Coordinates = [number, number]

export type LocationValue = {
  label: string
  coordinates?: Coordinates
  query?: string
}

export type HistoryEntry = {
  id: string
  origin: string
  destination: string
  createdAt: string
}

export type SavedRoute = HistoryEntry & {
  distanceMeters: number
  durationSeconds: number
  typicalDurationSeconds?: number
  speedKmh: number
  geometry: GeoJSON.LineString
  originCoordinates: Coordinates
  destinationCoordinates: Coordinates
}

export type SearchSuggestion = {
  id: string
  label: string
  coordinates: Coordinates
}
