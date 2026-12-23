import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Toaster } from '@/components/ui/toaster'
import { useToast } from '@/hooks/use-toast'
import {
  Activity,
  BatteryMedium,
  CheckCircle2,
  Database,
  FileJson,
  FilePenLine,
  Loader2,
  RadioTower,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import './App.css'

interface ArchiveFormData {
  number: number
  source: string
  location: string
  unit: string
  device_id: string
  battery_level?: number
  calibrated: boolean
  updated: boolean
}

interface HealthInfo {
  status?: string
  service?: string
  demo?: boolean
  timestamp?: string
}

interface ArchiveInspection {
  id: string
  payload: unknown
}

interface ArchiveRecord {
  id: string
  number: number
  timestamp: string
  created_at: string
  updated_at?: string
  metadata?: {
    source?: string
    location?: string
    unit?: string
    device_id?: string
    battery_level?: number
    calibrated?: boolean
    updated?: boolean
  }
}

const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL as string | undefined
const API_BASE_URL = configuredApiBaseUrl === 'same-origin' || configuredApiBaseUrl === 'local-only'
  ? ''
  : (configuredApiBaseUrl ?? 'https://myarchives-backend.onrender.com').replace(/\/$/, '')
const ARCHIVE_DEMO = import.meta.env.VITE_ARCHIVE_DEMO === 'true'
const STATIC_BROWSER_LOCAL = configuredApiBaseUrl === 'local-only' || (!configuredApiBaseUrl && typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app'))
const LOCAL_ARCHIVES_KEY = 'myarchives.local-demo-archives.v1'

type BackendStatus = 'checking' | 'online' | 'offline' | 'local'

const defaultFormValues: ArchiveFormData = {
  number: 99.8,
  source: 'temperature_sensor',
  location: 'server_room',
  unit: 'celsius',
  device_id: 'temp_001',
  battery_level: 85,
  calibrated: true,
  updated: true,
}

function frameChecksum(text: string) {
  let hash = 0
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

function seedLocalArchives(): ArchiveRecord[] {
  const now = Date.now()
  const timestamp = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString()
  return [
    {
      id: 'local-temp-001',
      number: 99.8,
      timestamp: timestamp(4),
      created_at: timestamp(4),
      metadata: { source: 'temperature_sensor', location: 'server_room', unit: 'celsius', device_id: 'temp_001', battery_level: 85, calibrated: true, updated: true },
    },
    {
      id: 'local-hum-002',
      number: 41.6,
      timestamp: timestamp(13),
      created_at: timestamp(13),
      metadata: { source: 'humidity_sensor', location: 'greenhouse', unit: 'percent', device_id: 'hum_002', battery_level: 63, calibrated: true, updated: false },
    },
    {
      id: 'local-pressure-003',
      number: 101.3,
      timestamp: timestamp(28),
      created_at: timestamp(28),
      metadata: { source: 'pressure_sensor', location: 'roof_array', unit: 'kpa', device_id: 'baro_003', battery_level: 32, calibrated: false, updated: true },
    },
  ]
}

// Stored parse state so the UI can disclose corruption instead of hiding it.
export interface StorageHealth {
  corrupted: boolean
  rescuedCount: number
}
export const storageHealth: StorageHealth = { corrupted: false, rescuedCount: 0 }

function readLocalArchives(): ArchiveRecord[] {
  const raw = window.localStorage.getItem(LOCAL_ARCHIVES_KEY)
  if (!raw) {
    const seeded = seedLocalArchives()
    window.localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(seeded))
    return seeded
  }
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id === 'string') : []
  } catch {
    // 2026-12-23: previously this silently returned fresh seed data — verified
    // live that corrupting the storage key made every user record vanish with
    // zero disclosure while the UI showed demo seeds as normal. User data is
    // sacred: preserve the corrupt payload untouched under a rescue key (so
    // nothing is ever destroyed), disclose corruption to the UI, and start
    // the session EMPTY rather than impersonating the user's archive with
    // demo seeds.
    try {
      window.localStorage.setItem(`${LOCAL_ARCHIVES_KEY}.corrupt-backup`, raw)
    } catch { /* even the rescue can fail at quota — the original key is never overwritten either way */ }
    storageHealth.corrupted = true
    return []
  }
}

export class StorageWriteError extends Error {}

function writeLocalArchives(records: ArchiveRecord[]) {
  try {
    window.localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(records))
  } catch (err) {
    // Quota exhaustion must surface honestly, not die as an unhandled
    // exception — the user believing a save landed when it didn't is silent
    // data loss by another door (verified 2026-12-23).
    throw new StorageWriteError('Browser storage is full — the record was NOT saved. Export your archive and clear space before adding more.')
  }
}

function exportLocalArchivesJson() {
  const raw = window.localStorage.getItem(LOCAL_ARCHIVES_KEY) || '[]'
  const blob = new Blob([raw], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `myarchives-export-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

function localArchivePayload(record: ArchiveRecord) {
  return { success: true, data: record, demo: true, local: true, timestamp: new Date().toISOString() }
}

function timeAgo(value: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

function App() {
  const [isLoading, setIsLoading] = useState(false)
  // Synchronous re-entry latches: useState-backed `disabled` only applies after
  // React flushes a render, so a rapid double-click enters the async handler
  // twice before the button ever disables — duplicating the archive write.
  const submitInFlight = useRef(false)
  const deleteInFlight = useRef<Set<string>>(new Set())
  const healthCheckInFlight = useRef(false)
  const [createdArchives, setCreatedArchives] = useState<string[]>([])
  const [archiveFeed, setArchiveFeed] = useState<ArchiveRecord[]>([])
  const [feedLoading, setFeedLoading] = useState(false)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set())
  const [editingArchiveId, setEditingArchiveId] = useState<string | null>(null)
  const [backendStatus, setBackendStatus] = useState<BackendStatus>(STATIC_BROWSER_LOCAL ? 'local' : 'checking')
  const [healthChecking, setHealthChecking] = useState(false)
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const [healthInfo, setHealthInfo] = useState<HealthInfo | null>(STATIC_BROWSER_LOCAL ? { status: 'browser-local static demo', service: 'localStorage telemetry store', demo: true } : null)
  const [feedDegraded, setFeedDegraded] = useState(false)
  const [inspectedArchive, setInspectedArchive] = useState<ArchiveInspection | null>(null)
  const [inspectLoadingId, setInspectLoadingId] = useState<string | null>(null)
  const { toast } = useToast()

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
    reset,
  } = useForm<ArchiveFormData>({ defaultValues: defaultFormValues })

  const calibratedValue = watch('calibrated')
  const updatedValue = watch('updated')
  const watchedValues = watch()
  const editing = Boolean(editingArchiveId)
  const degradedReadOnly = feedDegraded && backendStatus !== 'local'

  const payload = useMemo(() => ({
    number: Number(watchedValues.number),
    metadata: {
      source: watchedValues.source,
      location: watchedValues.location,
      unit: watchedValues.unit,
      device_id: watchedValues.device_id,
      ...(watchedValues.battery_level !== undefined && !Number.isNaN(watchedValues.battery_level) ? { battery_level: Number(watchedValues.battery_level) } : {}),
      calibrated: watchedValues.calibrated,
      updated: watchedValues.updated,
    },
  }), [watchedValues])

  const payloadText = useMemo(() => JSON.stringify(payload, null, 2), [payload])
  const checksum = frameChecksum(payloadText)
  const stats = useMemo(() => {
    const calibrated = archiveFeed.filter(archive => archive.metadata?.calibrated).length
    const batteryValues = archiveFeed.map(archive => archive.metadata?.battery_level).filter((value): value is number => typeof value === 'number')
    const averageBattery = batteryValues.length ? Math.round(batteryValues.reduce((sum, value) => sum + value, 0) / batteryValues.length) : null
    return { total: archiveFeed.length, calibrated, averageBattery }
  }, [archiveFeed])

  const loadLocalArchives = () => {
    setArchiveFeed(readLocalArchives().slice(0, 8))
    setLatencyMs(0)
    setLastSync(new Date())
    setFeedLoading(false)
  }

  const loadArchives = async (statusOverride?: BackendStatus) => {
    const effectiveBackendStatus = statusOverride ?? backendStatus
    if (effectiveBackendStatus === 'local') {
      loadLocalArchives()
      return
    }
    setFeedLoading(true)
    const started = performance.now()
    try {
      const response = await fetch(`${API_BASE_URL}/api/archives`, {
        headers: { Accept: 'application/json' },
        cache: 'no-cache',
      })
      if (!response.ok) throw new Error(`Archive feed returned ${response.status}`)
      const data = await response.json()
      setArchiveFeed(Array.isArray(data.data) ? data.data.slice(0, 8) : [])
      // Honest degraded-state surfacing: when upstream storage is unreachable
      // the API serves demo data with demo:true + degraded:true — the interface
      // must say exactly that, not imply a healthy live feed.
      setFeedDegraded(data.degraded === true && data.demo === true)
      setLatencyMs(Math.round(performance.now() - started))
      setLastSync(new Date())
    } catch (error) {
      console.error('Failed to load archive feed:', error)
    } finally {
      setFeedLoading(false)
    }
  }

  const checkBackendHealth = async () => {
    if (STATIC_BROWSER_LOCAL) {
      setBackendStatus('local')
      setHealthInfo({ status: 'browser-local static demo', service: 'localStorage telemetry store', demo: true })
      loadLocalArchives()
      return
    }
    if (healthCheckInFlight.current) return
    healthCheckInFlight.current = true
    setHealthChecking(true)
    try {
      const started = performance.now()
      const response = await fetch(`${API_BASE_URL}/health`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        mode: 'cors',
        cache: 'no-cache',
        signal: AbortSignal.timeout(4500),
      })
      setLatencyMs(Math.round(performance.now() - started))
      if (response.ok) {
        setHealthInfo(await response.json().catch(() => null))
        setBackendStatus('online')
        void loadArchives('online')
      } else {
        setBackendStatus('local')
        setHealthInfo({ status: 'browser-local fallback', service: 'localStorage telemetry store', demo: true })
        loadLocalArchives()
      }
    } catch (error) {
      console.error('Backend health check failed:', error)
      setBackendStatus('local')
      setHealthInfo({ status: 'browser-local fallback', service: 'localStorage telemetry store', demo: true })
      loadLocalArchives()
    } finally {
      healthCheckInFlight.current = false
      setHealthChecking(false)
    }
  }

  useEffect(() => {
    // Initial mode selection needs one probe. Continuous re-probing would turn
    // every visitor into a Render keep-alive loop, so recovery is explicit.
    void checkBackendHealth()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const deleteArchive = async (id: string) => {
    if (degradedReadOnly) {
      toast({ title: 'Read-only degraded archive', description: 'Writes fail closed because production storage is unavailable.', variant: 'destructive', duration: 5000 })
      return
    }
    if (deleteInFlight.current.has(id)) return
    deleteInFlight.current.add(id)
    setDeletingIds(previous => new Set(previous).add(id))
    try {
      if (backendStatus === 'local') {
        writeLocalArchives(readLocalArchives().filter(archive => archive.id !== id))
        if (editingArchiveId === id) {
          setEditingArchiveId(null)
          reset(defaultFormValues)
        }
        if (inspectedArchive?.id === id) setInspectedArchive(null)
        toast({ title: 'Local archive deleted', description: id, duration: 3500 })
        loadLocalArchives()
        return
      }
      const response = await fetch(`${API_BASE_URL}/api/archives/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Delete returned ${response.status}`)
      if (editingArchiveId === id) {
        setEditingArchiveId(null)
        reset(defaultFormValues)
      }
      if (inspectedArchive?.id === id) setInspectedArchive(null)
      toast({ title: 'Archive deleted', description: id, duration: 3500 })
      await loadArchives()
    } catch (error) {
      toast({ title: 'Delete failed', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' })
    } finally {
      deleteInFlight.current.delete(id)
      setDeletingIds(previous => {
        const next = new Set(previous)
        next.delete(id)
        return next
      })
    }
  }

  const inspectArchive = async (archive: ArchiveRecord) => {
    if (inspectedArchive?.id === archive.id) {
      setInspectedArchive(null)
      return
    }
    setInspectLoadingId(archive.id)
    try {
      if (backendStatus === 'local') {
        setInspectedArchive({ id: archive.id, payload: localArchivePayload(archive) })
        return
      }
      const response = await fetch(`${API_BASE_URL}/api/archives/${archive.id}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-cache',
      })
      if (!response.ok) throw new Error(`Archive detail returned ${response.status}`)
      const payload = await response.json()
      setInspectedArchive({ id: archive.id, payload })
    } catch (error) {
      toast({ title: 'Inspection failed', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' })
    } finally {
      setInspectLoadingId(null)
    }
  }

  const startEdit = (archive: ArchiveRecord) => {
    if (degradedReadOnly) {
      toast({ title: 'Read-only degraded archive', description: 'Inspecting remains available, but editing is disabled until production storage recovers.', duration: 5000 })
      return
    }
    setEditingArchiveId(archive.id)
    reset({
      number: archive.number,
      source: archive.metadata?.source ?? '',
      location: archive.metadata?.location ?? '',
      unit: archive.metadata?.unit ?? '',
      device_id: archive.metadata?.device_id ?? '',
      battery_level: archive.metadata?.battery_level,
      calibrated: archive.metadata?.calibrated ?? false,
      updated: archive.metadata?.updated ?? true,
    })
  }

  const cancelEdit = () => {
    setEditingArchiveId(null)
    reset(defaultFormValues)
  }

  const submitArchiveData = async (data: ArchiveFormData) => {
    if (degradedReadOnly) {
      toast({ title: 'Read-only degraded archive', description: 'This telemetry was not written: production storage is unavailable and the API fails closed.', variant: 'destructive', duration: 7000 })
      return
    }
    if (submitInFlight.current) return
    submitInFlight.current = true
    setIsLoading(true)
    try {
      const isEditing = Boolean(editingArchiveId)
      if (backendStatus === 'local') {
        const records = readLocalArchives()
        const now = new Date().toISOString()
        let record: ArchiveRecord
        if (isEditing && editingArchiveId) {
          const existing = records.find(item => item.id === editingArchiveId)
          if (!existing) throw new Error('Archive entry not found in browser-local store')
          record = { ...existing, number: payload.number, timestamp: now, updated_at: now, metadata: payload.metadata }
          writeLocalArchives(records.map(item => item.id === editingArchiveId ? record : item))
        } else {
          record = {
            id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
            number: payload.number,
            timestamp: now,
            created_at: now,
            metadata: payload.metadata,
          }
          writeLocalArchives([record, ...records])
        }
        if (isEditing) {
          toast({ title: 'Local archive updated', description: record.id, duration: 5000 })
          setEditingArchiveId(null)
          reset(defaultFormValues)
        } else {
          setCreatedArchives(previous => [record.id, ...previous.slice(0, 4)])
          toast({ title: 'Local archive created', description: record.id, duration: 5000 })
        }
        loadLocalArchives()
        return
      }
      const response = await fetch(`${API_BASE_URL}/api/archives${isEditing ? `/${editingArchiveId}` : ''}`, {
        method: isEditing ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        mode: 'cors',
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000),
      })
      const responseData = await response.json()

      if (!response.ok) {
        let errorMessage = isEditing ? 'Failed to update archive entry' : 'Failed to submit data'
        if (response.status === 400) {
          errorMessage = `Validation Error: ${responseData.error || responseData.message || 'Invalid data provided'}`
        } else if (response.status === 404) {
          errorMessage = `Archive entry not found on ${API_BASE_URL || window.location.origin}`
        } else if (response.status >= 400) {
          errorMessage = `HTTP ${response.status}: ${responseData.error || responseData.message || response.statusText}`
        }
        throw new Error(errorMessage)
      }

      const archiveId = responseData.data?.id || editingArchiveId || 'unknown-id'
      if (isEditing) {
        toast({ title: 'Archive updated', description: archiveId, duration: 5000 })
        setEditingArchiveId(null)
        reset(defaultFormValues)
      } else {
        setCreatedArchives(previous => [archiveId, ...previous.slice(0, 4)])
        toast({ title: 'Archive created', description: archiveId, duration: 5000 })
      }
      await loadArchives()
    } catch (error) {
      console.error('Error submitting archive data:', error)
      let errorMessage = 'Unknown error occurred'
      if (error instanceof TypeError && error.message.includes('fetch')) {
        errorMessage = `Network Error: Cannot connect to ${API_BASE_URL || window.location.origin}.`
      } else if (error instanceof Error) {
        errorMessage = error.name === 'AbortError' ? 'Request timeout: The server took too long to respond.' : error.message
      }
      toast({ title: 'Archive request failed', description: errorMessage, variant: 'destructive', duration: 9000 })
    } finally {
      submitInFlight.current = false
      setIsLoading(false)
    }
  }

  const inputClass = 'min-w-0 h-11 border-[#cbd8d4] bg-white font-mono text-sm text-[#172422] placeholder:text-[#8a9b96] shadow-sm focus-visible:ring-[#0d6865]/35 focus-visible:ring-offset-0'
  const labelClass = 'text-[12px] font-medium text-[#526760]'
  const degradedControlDescription = degradedReadOnly ? 'degraded-read-only-notice' : undefined
  const submitDisabled = isLoading || degradedReadOnly || backendStatus === 'offline' || backendStatus === 'checking'

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f4f7f5] text-[#172422]">

      <main className="relative mx-auto flex min-h-screen w-full max-w-[1480px] flex-col px-4 py-5 sm:px-6 lg:px-8">
        {storageHealth.corrupted && (
          <div className="mt-4 rounded-xl border border-[#b42318] bg-[#fef3f2] px-4 py-3 text-sm text-[#b42318]" role="alert">
            <strong>Browser storage could not be read.</strong> Your saved archive data appears corrupted — it has been preserved untouched under a rescue key in this browser rather than overwritten, and the list below started empty so demo data is never mistaken for your records. Export what you can and contact support if you need recovery help.
          </div>
        )}

        <header className="flex flex-col gap-4 border-b border-[#d7e2de] pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#526760]">
              <span className="rounded-full border border-[#b8d5cf] bg-[#e9f3f0] px-3 py-1 text-[#0d6865]">MyArchives</span>
              <span className="rounded-full border border-[#d7e2de] bg-white px-3 py-1">{backendStatus === 'local' ? 'Full CRUD · browser-local demo store' : feedDegraded ? 'Read-only · degraded demo data' : 'Full CRUD · real API'}</span>
            </div>
            <h1 className="max-w-3xl text-3xl font-semibold tracking-[-0.035em] text-[#172422] sm:text-4xl lg:text-[42px] lg:leading-[1.05]">
              Telemetry archive
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#526760]">
              {backendStatus === 'local' ? 'Create, inspect, edit and delete telemetry records in a browser-local demo store — writes stay in this browser and the storage contract remains visible.' : feedDegraded ? 'Upstream archive storage is unreachable — the API is serving its labeled demo dataset. Inspection stays available; create, update and delete fail closed rather than pretending temporary writes are persistent.' : 'Create, inspect, edit and delete telemetry records against a live Express API — the interface exposes the exact request contract.'}
            </p>
          </div>

          <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-[#d7e2de] bg-white font-mono text-center shadow-sm">
            <div className="border-r border-[#d7e2de] px-4 py-3">
              <div className="font-mono text-[11px] text-[#52665f]">API</div>
              <div className={`mt-1 flex items-center justify-center gap-1.5 text-sm ${backendStatus === 'online' ? 'text-[#237655]' : backendStatus === 'offline' ? 'text-[#b42318]' : 'text-[#9a5b13]'}`}>
                <span className={`h-2 w-2 rounded-full ${backendStatus === 'online' ? 'bg-[#237655]' : backendStatus === 'offline' ? 'bg-[#b42318]' : 'bg-[#9a5b13]'}`} />
                {backendStatus}
              </div>
            </div>
            <div className="border-r border-[#d7e2de] px-4 py-3">
              <div className="font-mono text-[11px] text-[#52665f]">Latency</div>
              <div className="mt-1 text-sm text-[#172422]">{latencyMs === null ? '—' : `${latencyMs}ms`}</div>
            </div>
            <div className="px-4 py-3">
              <div className="font-mono text-[11px] text-[#52665f]">Records</div>
              <div className="mt-1 text-sm text-[#172422]">{stats.total}</div>
            </div>
          </div>
        </header>

        <section className="mt-5 grid flex-1 gap-5 lg:grid-cols-[440px_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-5">
            <section className="rounded-2xl border border-[#d7e2de] bg-white shadow-[0_14px_38px_rgba(35,58,53,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d7e2de] px-5 py-4">
                <div>
                  <div className="text-xs font-medium text-[#61766f]">Record composer</div>
                  <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em]">{editing ? 'Edit telemetry record' : 'New telemetry record'}</h2>
                </div>
                <span className={`rounded-full border px-3 py-1 font-mono text-xs ${editing ? 'border-[#f4b95f]/40 bg-[#9a5b13]/10 text-[#9a5b13]' : 'border-[#79f2c0]/35 bg-[#237655]/10 text-[#237655]'}`}>
                  {backendStatus === 'local' ? (editing ? 'Local update' : 'Local save') : editing ? 'PUT' : 'POST'}
                </span>
              </div>

              <form noValidate onSubmit={handleSubmit(submitArchiveData)} className="space-y-4 px-4 py-4 sm:space-y-5 sm:px-5 sm:py-5">
                <div className="grid grid-cols-1 min-[380px]:grid-cols-[1fr_118px] gap-3">
                  <div className="space-y-2 min-w-0">
                    <Label htmlFor="number" className={labelClass}>Reading</Label>
                    <Input
                      id="number"
                      type="number"
                      step="0.1"
                      placeholder="99.8"
                      {...register('number', {
                        required: 'Number is required',
                        min: { value: 0, message: 'Number must be positive' },
                        valueAsNumber: true,
                      })}
                      readOnly={degradedReadOnly}
                      aria-describedby={degradedControlDescription}
                      className={`${inputClass} text-xl font-semibold text-[#0d6865] ${errors.number ? 'border-[#ff8b7a]' : ''}`}
                    />
                    {errors.number && <p role="alert" className="text-xs text-[#b42318]">{errors.number.message}</p>}
                  </div>
                  <div className="space-y-2 min-w-0">
                    <Label htmlFor="unit" className={labelClass}>Unit</Label>
                    <Input id="unit" placeholder="celsius" {...register('unit', { required: 'Unit is required' })} readOnly={degradedReadOnly} aria-describedby={degradedControlDescription} className={`${inputClass} ${errors.unit ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.unit && <p role="alert" className="text-xs text-[#b42318]">{errors.unit.message}</p>}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="source" className={labelClass}>Source</Label>
                    <Input id="source" placeholder="temperature_sensor" {...register('source', { required: 'Source is required' })} readOnly={degradedReadOnly} aria-describedby={degradedControlDescription} className={`${inputClass} ${errors.source ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.source && <p role="alert" className="text-xs text-[#b42318]">{errors.source.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="location" className={labelClass}>Location</Label>
                    <Input id="location" placeholder="server_room" {...register('location', { required: 'Location is required' })} readOnly={degradedReadOnly} aria-describedby={degradedControlDescription} className={`${inputClass} ${errors.location ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.location && <p role="alert" className="text-xs text-[#b42318]">{errors.location.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="device_id" className={labelClass}>Device ID</Label>
                    <Input id="device_id" placeholder="temp_001" {...register('device_id', { required: 'Device ID is required' })} readOnly={degradedReadOnly} aria-describedby={degradedControlDescription} className={`${inputClass} ${errors.device_id ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.device_id && <p role="alert" className="text-xs text-[#b42318]">{errors.device_id.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="battery_level" className={labelClass}>Battery</Label>
                    <Input
                      id="battery_level"
                      type="number"
                      placeholder="85"
                      {...register('battery_level', {
                        min: { value: 0, message: 'Battery must be 0 or higher' },
                        max: { value: 100, message: 'Battery must be 100 or lower' },
                        valueAsNumber: true,
                      })}
                      readOnly={degradedReadOnly}
                      aria-describedby={degradedControlDescription}
                      className={`${inputClass} ${errors.battery_level ? 'border-[#ff8b7a]' : ''}`}
                    />
                    {errors.battery_level && <p role="alert" className="text-xs text-[#b42318]">{errors.battery_level.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label htmlFor="calibrated" className={`flex ${degradedReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'} items-center gap-3 rounded-2xl border border-[#d7e2de] bg-[#f7faf9] px-3 py-3`}>
                    <Checkbox id="calibrated" aria-label="Calibrated" checked={calibratedValue} onCheckedChange={checked => setValue('calibrated', !!checked)} disabled={degradedReadOnly} aria-describedby={degradedControlDescription} className="border-[#79f2c0]/50 data-[state=checked]:border-[#79f2c0] data-[state=checked]:bg-[#237655] data-[state=checked]:text-[#0c1519]" />
                    <span className="text-sm font-medium text-[#445a53]">Calibrated</span>
                  </label>
                  <label htmlFor="updated" className={`flex ${degradedReadOnly ? 'cursor-not-allowed' : 'cursor-pointer'} items-center gap-3 rounded-2xl border border-[#d7e2de] bg-[#f7faf9] px-3 py-3`}>
                    <Checkbox id="updated" aria-label="Updated" checked={updatedValue} onCheckedChange={checked => setValue('updated', !!checked)} disabled={degradedReadOnly} aria-describedby={degradedControlDescription} className="border-[#f4b95f]/50 data-[state=checked]:border-[#f4b95f] data-[state=checked]:bg-[#9a5b13] data-[state=checked]:text-[#0c1519]" />
                    <span className="text-sm font-medium text-[#445a53]">Updated</span>
                  </label>
                </div>

                {degradedReadOnly && (
                  <div id="degraded-read-only-notice" className="rounded-2xl border border-[#e7c98f] bg-[#fff8eb] px-3 py-2 text-sm leading-5 text-[#76500f]">
                    Read-only degraded mode: writes are disabled because production archive storage is unavailable. The API returns 502 rather than accepting telemetry into non-persistent memory.
                  </div>
                )}

                <div className="flex flex-col gap-3 sm:flex-row">
                  <span className={`flex-1 ${submitDisabled ? 'cursor-not-allowed' : ''}`}>
                    <Button
                      type="submit"
                      disabled={submitDisabled}
                      className="h-12 w-full rounded-2xl bg-[#0d6865] text-sm font-semibold text-white shadow-sm transition hover:bg-[#0a5754] active:bg-[#084845] focus-visible:ring-[#0d6865]/35 disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      {isLoading ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : editing ? <FilePenLine className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                      {isLoading ? 'Saving' : degradedReadOnly ? 'Writes unavailable' : editing ? 'Update reading' : 'Save reading'}
                    </Button>
                  </span>
                  {editing ? (
                    <Button type="button" variant="outline" onClick={cancelEdit} disabled={isLoading} className="h-12 rounded-2xl border-[#cbd8d4] bg-transparent text-[#172422] hover:bg-[#eef4f1] active:bg-[#dfe9e6] hover:text-[#172422]">
                      <X className="h-4 w-4" /> Cancel
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" onClick={() => reset(defaultFormValues)} disabled={isLoading} className="h-12 rounded-2xl border-[#cbd8d4] bg-transparent text-[#172422] hover:bg-[#eef4f1] active:bg-[#dfe9e6] hover:text-[#172422]">
                      <RotateCcw className="h-4 w-4" /> Reset
                    </Button>
                  )}
                </div>
              </form>
            </section>

            <section className="relative overflow-hidden rounded-2xl border border-[#23423c] bg-[#07110f] shadow-[0_10px_28px_rgba(23,36,34,0.12)]">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 font-mono text-[11px] uppercase tracking-[0.18em] text-[#78958e]">
                <span>request payload</span>
                <span className="text-[#7ee0b4]">crc {checksum}</span>
              </div>
              <pre className="max-h-[330px] overflow-auto whitespace-pre-wrap px-5 py-4 font-mono text-[12px] leading-6 text-[#a6e8ca]" tabIndex={0} aria-label="Request payload preview">{payloadText}</pre>
              <div className="border-t border-white/10 px-5 py-3 font-mono text-[11px] text-[#78958e]">
                {backendStatus === 'local' ? `${editing ? 'UPDATE' : 'STORE'} localStorage://${LOCAL_ARCHIVES_KEY}${editing ? `/${editingArchiveId}` : ''}` : feedDegraded ? 'READ-ONLY degraded mode · POST/PUT/DELETE fail closed with 502' : `${editing ? 'PUT' : 'POST'} ${(API_BASE_URL || window.location.origin)}/api/archives${editing ? `/${editingArchiveId}` : ''}`}
              </div>
            </section>
          </div>

          <section className="flex min-h-[620px] min-w-0 flex-col rounded-2xl border border-[#d7e2de] bg-white shadow-[0_14px_38px_rgba(35,58,53,0.08)]">
            <div className="flex flex-col gap-4 border-b border-[#d7e2de] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-xs font-medium text-[#61766f]">Archive ledger</div>
                <h2 className="mt-1 text-2xl font-semibold tracking-[-0.025em]">Newest records</h2>
                <p className="mt-1 text-sm text-[#61766f]">{backendStatus === 'local' ? 'READ localStorage ledger' : 'GET /api/archives'} · {lastSync ? `synced ${lastSync.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'waiting for first sync'}</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="hidden rounded-full border border-[#d7e2de] px-3 py-1.5 font-mono text-xs text-[#526760] sm:block">
                  {stats.calibrated}/{stats.total} calibrated · {stats.averageBattery === null ? '—' : `${stats.averageBattery}% avg battery`}
                </div>
                {!STATIC_BROWSER_LOCAL && backendStatus === 'local' && (
                  <Button type="button" variant="outline" onClick={() => void checkBackendHealth()} disabled={healthChecking} aria-label="Retry archive API health check" className="rounded-full border-[#cbd8d4] bg-transparent text-[#172422] hover:bg-[#eef4f1] active:bg-[#dfe9e6] hover:text-[#172422]">
                    {healthChecking ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <RadioTower className="h-4 w-4" />} Retry API
                  </Button>
                )}
                {backendStatus === 'local' && (
                  <Button type="button" variant="outline" onClick={exportLocalArchivesJson} className="rounded-full border-[#cbd8d4] bg-transparent text-[#172422] hover:bg-[#eef4f1] active:bg-[#dfe9e6] hover:text-[#172422]">
                    Export JSON
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={() => void loadArchives()} disabled={feedLoading} className="rounded-full border-[#cbd8d4] bg-transparent text-[#172422] hover:bg-[#eef4f1] active:bg-[#dfe9e6] hover:text-[#172422]">
                  <RefreshCw className={`h-4 w-4 ${feedLoading ? 'animate-spin motion-reduce:animate-none' : ''}`} /> Refresh
                </Button>
              </div>
            </div>


            <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              {archiveFeed.length === 0 ? (
                <div className="grid h-full min-h-[280px] place-items-center rounded-2xl border border-dashed border-[#cbd8d4] bg-[#f8fbfa] text-center">
                  <div>
                    <Database className="mx-auto mb-3 h-8 w-8 text-[#8a9b96]" />
                    <p className="font-mono text-sm text-[#61766f]">{feedLoading ? 'Loading archive records…' : backendStatus === 'offline' ? 'Archive API is offline' : backendStatus === 'local' ? 'Browser-local archive ledger is empty' : 'No archive records loaded yet'}</p>
                  </div>
                </div>
              ) : archiveFeed.map((archive, index) => {
                const battery = archive.metadata?.battery_level
                const lowBattery = typeof battery === 'number' && battery < 35
                return (
                  <article key={archive.id} className={`group relative overflow-hidden rounded-2xl border transition hover:border-[#b8d5cf] hover:shadow-sm ${editingArchiveId === archive.id ? 'border-[#c9822e] bg-[#fffaf1] shadow-[0_0_0_1px_rgba(201,130,46,0.16)]' : 'border-[#d7e2de] bg-white'}`}>
                    <div className={`absolute inset-y-0 left-0 w-1 ${index === 0 ? 'bg-[#0d6865]' : 'bg-[#e3ebe8]'}`} />
                    <div className="grid gap-4 p-4 pl-5 xl:grid-cols-[150px_minmax(0,1fr)_auto] xl:items-center">
                      <div>
                        <div className="font-mono text-3xl font-semibold tracking-[-0.04em] text-[#0d6865]">
                          {archive.number}<span className="ml-1 text-sm font-normal text-[#61766f]">{archive.metadata?.unit ?? ''}</span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#52665f]">{timeAgo(archive.created_at)}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-[#d7e2de] bg-[#f4f8f6] px-2.5 py-1 font-mono text-xs text-[#243832]">{archive.metadata?.device_id ?? 'unknown-device'}</span>
                          <span className="rounded-full border border-[#d7e2de] px-2.5 py-1 font-mono text-xs text-[#526760]">{archive.metadata?.location ?? 'unknown-location'}</span>
                          <span className="rounded-full border border-[#d7e2de] px-2.5 py-1 font-mono text-xs text-[#526760]">{archive.metadata?.source ?? 'unknown-source'}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-[#52665f]">
                          <span>{archive.id}</span>
                          <span className="flex items-center gap-1.5"><BatteryMedium className={`h-3.5 w-3.5 ${lowBattery ? 'text-[#ff9c8e]' : 'text-[#9a5b13]'}`} />{battery ?? '—'}%</span>
                          {archive.metadata?.calibrated && <span className="flex items-center gap-1.5 text-[#237655]"><CheckCircle2 className="h-3.5 w-3.5" />Calibrated</span>}
                          {archive.updated_at && <span className="text-[#9a5b13]">Updated</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 xl:flex-col xl:items-end">
                        <Button type="button" variant="outline" size="sm" onClick={() => inspectArchive(archive)} disabled={inspectLoadingId === archive.id} className="rounded-full border-[#b8d5cf] bg-white text-xs font-medium text-[#0d6865] hover:bg-[#e9f3f0] active:bg-[#d9ebe7] hover:text-[#0a5754]">
                          {inspectLoadingId === archive.id ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <FileJson className="h-3.5 w-3.5" />} Inspect
                        </Button>
                        <span className={`inline-flex ${degradedReadOnly ? 'cursor-not-allowed' : ''}`}>
                          <Button type="button" variant="outline" size="sm" onClick={() => startEdit(archive)} disabled={degradedReadOnly} className="rounded-full border-[#cbd8d4] bg-transparent text-xs font-medium text-[#172422] hover:bg-[#eef4f1] active:bg-[#dfe9e6] hover:text-[#172422] disabled:cursor-not-allowed disabled:opacity-45">
                            <FilePenLine className="h-3.5 w-3.5" /> Edit
                          </Button>
                        </span>
                        <span className={`inline-flex ${degradedReadOnly || deletingIds.has(archive.id) ? 'cursor-not-allowed' : ''}`}>
                          <Button type="button" variant="ghost" size="sm" onClick={() => deleteArchive(archive.id)} disabled={degradedReadOnly || deletingIds.has(archive.id)} className="rounded-full text-xs font-medium text-[#b42318] hover:bg-[#fff1ef] active:bg-[#f8dcd8] hover:text-[#8f1d14] disabled:cursor-not-allowed disabled:opacity-45">
                            {deletingIds.has(archive.id) ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <Trash2 className="h-3.5 w-3.5" />} Delete
                          </Button>
                        </span>
                      </div>
                    </div>
                    {inspectedArchive?.id === archive.id && (
                      <div className="mx-4 mb-4 ml-5 overflow-hidden rounded-xl border border-[#23423c] bg-[#07110f]">
                        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#78958e]">
                          <span>{backendStatus === 'local' ? 'READ local record' : `GET /api/archives/${archive.id}`}</span>
                          <span className="text-[#7ee0b4]">record detail</span>
                        </div>
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap px-3 py-3 font-mono text-[11px] leading-5 text-[#a6e8ca]" tabIndex={0} aria-label="Archive inspection payload">{JSON.stringify(inspectedArchive.payload, null, 2)}</pre>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>

            <div className="border-t border-[#d7e2de] px-5 py-3 font-mono text-[11px] leading-5 text-[#52665f]">
              <span className="text-[#61766f]">{backendStatus === 'local' ? 'local storage contract → ' : 'GET /health → '}</span>
              <span className="text-[#526760]">{healthInfo ? JSON.stringify({ status: healthInfo.status, service: healthInfo.service, demo: healthInfo.demo }) : '{"status":"checking"}'}</span>
            </div>
            <div className="flex flex-col gap-2 border-t border-[#d7e2de] px-5 py-4 font-mono text-[11px] text-[#52665f] sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2"><RadioTower className="h-3.5 w-3.5 text-[#237655]" />{backendStatus === 'local' ? (STATIC_BROWSER_LOCAL ? 'explicit browser-local static demo · full CRUD visible in the interface' : 'explicit browser-local fallback · full CRUD visible · API retry is user-directed') : feedDegraded ? 'degraded archive API · read-only inspection; writes fail closed' : ARCHIVE_DEMO ? 'explicit demo archive API · full CRUD visible in the interface' : 'archive API · full CRUD visible in the interface'}</span>
              <span className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 text-[#9a5b13]" />validated numeric payload · battery constrained 0-100</span>
            </div>
            {createdArchives.length > 0 && (
              <div className="border-t border-[#d7e2de] px-5 py-3 font-mono text-[11px] text-[#237655]">
                created this session: {createdArchives.join(' · ')}
              </div>
            )}
          </section>
        </section>
      </main>
      <Toaster />
    </div>
  )
}

export default App
