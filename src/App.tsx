import { useEffect, useMemo, useState } from 'react'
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

function readLocalArchives(): ArchiveRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_ARCHIVES_KEY)
    if (!raw) {
      const seeded = seedLocalArchives()
      window.localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(seeded))
      return seeded
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(item => item && typeof item.id === 'string') : []
  } catch {
    return seedLocalArchives()
  }
}

function writeLocalArchives(records: ArchiveRecord[]) {
  window.localStorage.setItem(LOCAL_ARCHIVES_KEY, JSON.stringify(records))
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
  const [createdArchives, setCreatedArchives] = useState<string[]>([])
  const [archiveFeed, setArchiveFeed] = useState<ArchiveRecord[]>([])
  const [feedLoading, setFeedLoading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [editingArchiveId, setEditingArchiveId] = useState<string | null>(null)
  const [backendStatus, setBackendStatus] = useState<BackendStatus>(STATIC_BROWSER_LOCAL ? 'local' : 'checking')
  const [latencyMs, setLatencyMs] = useState<number | null>(null)
  const [lastSync, setLastSync] = useState<Date | null>(null)
  const [healthInfo, setHealthInfo] = useState<HealthInfo | null>(STATIC_BROWSER_LOCAL ? { status: 'browser-local static demo', service: 'localStorage telemetry store', demo: true } : null)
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

  const loadArchives = async () => {
    if (backendStatus === 'local') {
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
    const started = performance.now()
    try {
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
        void loadArchives()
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
    }
  }

  useEffect(() => {
    void checkBackendHealth()
    const healthCheckInterval = setInterval(() => void checkBackendHealth(), 30000)
    return () => clearInterval(healthCheckInterval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const deleteArchive = async (id: string) => {
    setDeletingId(id)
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
      setDeletingId(null)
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
      setIsLoading(false)
    }
  }

  const inputClass = 'h-11 border-white/10 bg-white/[0.055] font-mono text-sm text-[#e9f4ef] placeholder:text-[#57716c] focus-visible:ring-[#79f2c0]/50 focus-visible:ring-offset-0'
  const labelClass = 'font-mono text-[11px] uppercase tracking-[0.18em] text-[#8aa9a2]'

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0c1519] text-[#e9f4ef]">
      <div className="pointer-events-none fixed inset-0 opacity-[0.16]" style={{ backgroundImage: 'linear-gradient(rgba(121,242,192,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(121,242,192,0.12) 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_15%_0%,rgba(121,242,192,0.13),transparent_30%),radial-gradient(circle_at_90%_12%,rgba(244,185,95,0.10),transparent_28%),linear-gradient(180deg,rgba(12,21,25,0),#0c1519_82%)]" />

      <main className="relative mx-auto flex min-h-screen w-full max-w-[1480px] flex-col px-4 py-5 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-[0.22em] text-[#8aa9a2]">
              <span className="rounded-full border border-[#79f2c0]/30 bg-[#79f2c0]/10 px-3 py-1 text-[#9ff5cf]">telemetry intake console</span>
              <span className="rounded-full border border-white/10 px-3 py-1">full CRUD · {backendStatus === 'local' ? 'browser-local fallback' : 'real API'}</span>
            </div>
            <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.045em] text-[#f4fbf7] sm:text-5xl lg:text-6xl">
              MyArchives sensor intake
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#9bb5ae] sm:text-base">
              {backendStatus === 'local' ? 'Validate, transmit, edit and delete telemetry archive entries in an explicit browser-local static demo — the storage contract stays visible instead of being hidden.' : 'Validate, transmit, edit and delete telemetry archive entries against a live Express API — the interface exposes the request instead of hiding it.'}
            </p>
          </div>

          <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.045] font-mono text-center backdrop-blur">
            <div className="border-r border-white/10 px-4 py-3">
              <div className="text-[10px] uppercase tracking-[0.18em] text-[#78958e]">api</div>
              <div className={`mt-1 flex items-center justify-center gap-1.5 text-sm ${backendStatus === 'online' ? 'text-[#79f2c0]' : backendStatus === 'offline' ? 'text-[#ff8b7a]' : 'text-[#f4b95f]'}`}>
                <span className={`h-2 w-2 rounded-full ${backendStatus === 'online' ? 'bg-[#79f2c0] shadow-[0_0_14px_#79f2c0]' : backendStatus === 'offline' ? 'bg-[#ff8b7a]' : 'bg-[#f4b95f]'}`} />
                {backendStatus}
              </div>
            </div>
            <div className="border-r border-white/10 px-4 py-3">
              <div className="text-[10px] uppercase tracking-[0.18em] text-[#78958e]">latency</div>
              <div className="mt-1 text-sm text-[#e9f4ef]">{latencyMs === null ? '—' : `${latencyMs}ms`}</div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[10px] uppercase tracking-[0.18em] text-[#78958e]">records</div>
              <div className="mt-1 text-sm text-[#e9f4ef]">{stats.total}</div>
            </div>
          </div>
        </header>

        <section className="mt-5 grid flex-1 gap-5 lg:grid-cols-[440px_minmax(0,1fr)]">
          <div className="flex flex-col gap-5">
            <section className="rounded-3xl border border-white/10 bg-[#111f24]/92 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#8aa9a2]">intake composer</div>
                  <h2 className="mt-1 text-xl font-semibold tracking-[-0.02em]">{editing ? 'Edit archive frame' : 'New archive frame'}</h2>
                </div>
                <span className={`rounded-full border px-3 py-1 font-mono text-xs ${editing ? 'border-[#f4b95f]/40 bg-[#f4b95f]/10 text-[#f4b95f]' : 'border-[#79f2c0]/35 bg-[#79f2c0]/10 text-[#79f2c0]'}`}>
                  {backendStatus === 'local' ? (editing ? 'LOCAL UPDATE' : 'LOCAL WRITE') : editing ? 'PUT' : 'POST'}
                </span>
              </div>

              <form noValidate onSubmit={handleSubmit(submitArchiveData)} className="space-y-5 px-5 py-5">
                <div className="grid grid-cols-[1fr_118px] gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="number" className={labelClass}>reading</Label>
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
                      className={`${inputClass} text-xl font-semibold text-[#9ff5cf] ${errors.number ? 'border-[#ff8b7a]' : ''}`}
                    />
                    {errors.number && <p className="text-xs text-[#ff9c8e]">{errors.number.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="unit" className={labelClass}>unit</Label>
                    <Input id="unit" placeholder="celsius" {...register('unit', { required: 'Unit is required' })} className={`${inputClass} ${errors.unit ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.unit && <p className="text-xs text-[#ff9c8e]">{errors.unit.message}</p>}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="source" className={labelClass}>source</Label>
                    <Input id="source" placeholder="temperature_sensor" {...register('source', { required: 'Source is required' })} className={`${inputClass} ${errors.source ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.source && <p className="text-xs text-[#ff9c8e]">{errors.source.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="location" className={labelClass}>location</Label>
                    <Input id="location" placeholder="server_room" {...register('location', { required: 'Location is required' })} className={`${inputClass} ${errors.location ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.location && <p className="text-xs text-[#ff9c8e]">{errors.location.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="device_id" className={labelClass}>device id</Label>
                    <Input id="device_id" placeholder="temp_001" {...register('device_id', { required: 'Device ID is required' })} className={`${inputClass} ${errors.device_id ? 'border-[#ff8b7a]' : ''}`} />
                    {errors.device_id && <p className="text-xs text-[#ff9c8e]">{errors.device_id.message}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="battery_level" className={labelClass}>battery</Label>
                    <Input
                      id="battery_level"
                      type="number"
                      placeholder="85"
                      {...register('battery_level', {
                        min: { value: 0, message: 'Battery must be 0 or higher' },
                        max: { value: 100, message: 'Battery must be 100 or lower' },
                        valueAsNumber: true,
                      })}
                      className={`${inputClass} ${errors.battery_level ? 'border-[#ff8b7a]' : ''}`}
                    />
                    {errors.battery_level && <p className="text-xs text-[#ff9c8e]">{errors.battery_level.message}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label htmlFor="calibrated" className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] px-3 py-3">
                    <Checkbox id="calibrated" checked={calibratedValue} onCheckedChange={checked => setValue('calibrated', !!checked)} className="border-[#79f2c0]/50 data-[state=checked]:border-[#79f2c0] data-[state=checked]:bg-[#79f2c0] data-[state=checked]:text-[#0c1519]" />
                    <span className="font-mono text-xs uppercase tracking-[0.16em] text-[#b9cdc7]">calibrated</span>
                  </label>
                  <label htmlFor="updated" className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.045] px-3 py-3">
                    <Checkbox id="updated" checked={updatedValue} onCheckedChange={checked => setValue('updated', !!checked)} className="border-[#f4b95f]/50 data-[state=checked]:border-[#f4b95f] data-[state=checked]:bg-[#f4b95f] data-[state=checked]:text-[#0c1519]" />
                    <span className="font-mono text-xs uppercase tracking-[0.16em] text-[#b9cdc7]">updated</span>
                  </label>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <Button
                    type="submit"
                    disabled={isLoading || backendStatus === 'offline' || backendStatus === 'checking'}
                    className="h-12 flex-1 rounded-2xl bg-[#79f2c0] font-mono text-sm font-bold uppercase tracking-[0.14em] text-[#07120e] shadow-[0_0_28px_rgba(121,242,192,0.18)] hover:bg-[#9ff5cf]"
                  >
                    {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? <FilePenLine className="h-4 w-4" /> : <Send className="h-4 w-4" />}
                    {isLoading ? 'transmitting' : editing ? 'commit update' : 'transmit frame'}
                  </Button>
                  {editing ? (
                    <Button type="button" variant="outline" onClick={cancelEdit} disabled={isLoading} className="h-12 rounded-2xl border-white/15 bg-transparent text-[#e9f4ef] hover:bg-white/10 hover:text-white">
                      <X className="h-4 w-4" /> cancel
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" onClick={() => reset(defaultFormValues)} disabled={isLoading} className="h-12 rounded-2xl border-white/15 bg-transparent text-[#e9f4ef] hover:bg-white/10 hover:text-white">
                      <RotateCcw className="h-4 w-4" /> reset
                    </Button>
                  )}
                </div>
              </form>
            </section>

            <section className="relative overflow-hidden rounded-3xl border border-[#79f2c0]/20 bg-[#07110f]/95 shadow-[0_24px_80px_rgba(0,0,0,0.30)]">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#79f2c0] to-transparent opacity-70" />
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 font-mono text-[11px] uppercase tracking-[0.18em] text-[#8aa9a2]">
                <span>outgoing frame</span>
                <span className="text-[#79f2c0]">crc {checksum}</span>
              </div>
              <pre className="max-h-[330px] overflow-auto whitespace-pre-wrap px-5 py-4 font-mono text-[12px] leading-6 text-[#a6e8ca]">{payloadText}</pre>
              <div className="border-t border-white/10 px-5 py-3 font-mono text-[11px] text-[#78958e]">
                {backendStatus === 'local' ? `${editing ? 'UPDATE' : 'STORE'} localStorage://${LOCAL_ARCHIVES_KEY}${editing ? `/${editingArchiveId}` : ''}` : `${backendStatus === 'local' ? (editing ? 'LOCAL UPDATE' : 'LOCAL WRITE') : editing ? 'PUT' : 'POST'} ${(API_BASE_URL || window.location.origin)}/api/archives${editing ? `/${editingArchiveId}` : ''}`}
              </div>
            </section>
          </div>

          <section className="flex min-h-[620px] flex-col rounded-3xl border border-white/10 bg-[#101b20]/92 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur">
            <div className="flex flex-col gap-4 border-b border-white/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#8aa9a2]">live archive ledger</div>
                <h2 className="mt-1 text-2xl font-semibold tracking-[-0.025em]">Newest telemetry records</h2>
                <p className="mt-1 text-sm text-[#8fa9a2]">{backendStatus === 'local' ? 'READ localStorage archive ledger' : 'GET /api/archives'} · {lastSync ? `synced ${lastSync.toLocaleTimeString()}` : 'waiting for first sync'}</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="hidden rounded-full border border-white/10 px-3 py-1.5 font-mono text-xs text-[#9bb5ae] sm:block">
                  {stats.calibrated}/{stats.total} calibrated · {stats.averageBattery === null ? '—' : `${stats.averageBattery}% avg battery`}
                </div>
                <Button type="button" variant="outline" onClick={loadArchives} disabled={feedLoading} className="rounded-full border-white/15 bg-transparent text-[#e9f4ef] hover:bg-white/10 hover:text-white">
                  <RefreshCw className={`h-4 w-4 ${feedLoading ? 'animate-spin' : ''}`} /> refresh
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-3 border-b border-white/10 font-mono text-center text-[11px] uppercase tracking-[0.18em] text-[#78958e]">
              <div className="border-r border-white/10 px-3 py-3"><span className="block text-lg normal-case tracking-normal text-[#e9f4ef]">{stats.total}</span>records</div>
              <div className="border-r border-white/10 px-3 py-3"><span className="block text-lg normal-case tracking-normal text-[#79f2c0]">{stats.calibrated}</span>calibrated</div>
              <div className="px-3 py-3"><span className="block text-lg normal-case tracking-normal text-[#f4b95f]">{stats.averageBattery ?? '—'}</span>avg battery</div>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
              {archiveFeed.length === 0 ? (
                <div className="grid h-full min-h-[280px] place-items-center rounded-2xl border border-dashed border-white/12 bg-white/[0.025] text-center">
                  <div>
                    <Database className="mx-auto mb-3 h-8 w-8 text-[#57716c]" />
                    <p className="font-mono text-sm text-[#8aa9a2]">{feedLoading ? 'Loading archive records…' : backendStatus === 'offline' ? 'Archive API is offline' : backendStatus === 'local' ? 'Browser-local archive ledger is empty' : 'No archive records loaded yet'}</p>
                  </div>
                </div>
              ) : archiveFeed.map((archive, index) => {
                const battery = archive.metadata?.battery_level
                const lowBattery = typeof battery === 'number' && battery < 35
                return (
                  <article key={archive.id} className={`group relative overflow-hidden rounded-2xl border bg-white/[0.035] transition hover:bg-white/[0.055] ${editingArchiveId === archive.id ? 'border-[#f4b95f]/55 shadow-[0_0_0_1px_rgba(244,185,95,0.18)]' : 'border-white/10'}`}>
                    <div className={`absolute inset-y-0 left-0 w-1 ${index === 0 ? 'bg-[#79f2c0]' : 'bg-white/10'}`} />
                    <div className="grid gap-4 p-4 pl-5 xl:grid-cols-[150px_minmax(0,1fr)_auto] xl:items-center">
                      <div>
                        <div className="font-mono text-3xl font-semibold tracking-[-0.04em] text-[#9ff5cf]">
                          {archive.number}<span className="ml-1 text-sm font-normal text-[#8aa9a2]">{archive.metadata?.unit ?? ''}</span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.16em] text-[#78958e]">{timeAgo(archive.created_at)}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-1 font-mono text-xs text-[#dcebe5]">{archive.metadata?.device_id ?? 'unknown-device'}</span>
                          <span className="rounded-full border border-white/10 px-2.5 py-1 font-mono text-xs text-[#9bb5ae]">{archive.metadata?.location ?? 'unknown-location'}</span>
                          <span className="rounded-full border border-white/10 px-2.5 py-1 font-mono text-xs text-[#9bb5ae]">{archive.metadata?.source ?? 'unknown-source'}</span>
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[11px] text-[#78958e]">
                          <span>{archive.id}</span>
                          <span className="flex items-center gap-1.5"><BatteryMedium className={`h-3.5 w-3.5 ${lowBattery ? 'text-[#ff9c8e]' : 'text-[#f4b95f]'}`} />{battery ?? '—'}%</span>
                          {archive.metadata?.calibrated && <span className="flex items-center gap-1.5 text-[#79f2c0]"><CheckCircle2 className="h-3.5 w-3.5" />calibrated</span>}
                          {archive.updated_at && <span className="text-[#f4b95f]">updated</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 xl:flex-col xl:items-end">
                        <Button type="button" variant="outline" size="sm" onClick={() => inspectArchive(archive)} disabled={inspectLoadingId === archive.id} className="rounded-full border-[#79f2c0]/20 bg-transparent font-mono text-xs text-[#9ff5cf] hover:bg-[#79f2c0]/10 hover:text-[#c8f9e3]">
                          {inspectLoadingId === archive.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileJson className="h-3.5 w-3.5" />} inspect
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => startEdit(archive)} className="rounded-full border-white/15 bg-transparent font-mono text-xs text-[#e9f4ef] hover:bg-white/10 hover:text-white">
                          <FilePenLine className="h-3.5 w-3.5" /> edit
                        </Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => deleteArchive(archive.id)} disabled={deletingId === archive.id} className="rounded-full font-mono text-xs text-[#ff9c8e] hover:bg-[#ff8b7a]/10 hover:text-[#ffb0a6]">
                          {deletingId === archive.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} delete
                        </Button>
                      </div>
                    </div>
                    {inspectedArchive?.id === archive.id && (
                      <div className="mx-4 mb-4 ml-5 overflow-hidden rounded-xl border border-[#79f2c0]/20 bg-black/28">
                        <div className="flex items-center justify-between border-b border-white/10 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#8aa9a2]">
                          <span>{backendStatus === 'local' ? 'READ local archive frame' : `GET /api/archives/${archive.id}`}</span>
                          <span className="text-[#79f2c0]">detail contract</span>
                        </div>
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap px-3 py-3 font-mono text-[11px] leading-5 text-[#a6e8ca]">{JSON.stringify(inspectedArchive.payload, null, 2)}</pre>
                      </div>
                    )}
                  </article>
                )
              })}
            </div>

            <div className="border-t border-white/10 px-5 py-3 font-mono text-[11px] leading-5 text-[#78958e]">
              <span className="text-[#8aa9a2]">{backendStatus === 'local' ? 'local storage contract → ' : 'GET /health → '}</span>
              <span className="text-[#a6e8ca]">{healthInfo ? JSON.stringify({ status: healthInfo.status, service: healthInfo.service, demo: healthInfo.demo }) : '{"status":"checking"}'}</span>
            </div>
            <div className="flex flex-col gap-2 border-t border-white/10 px-5 py-4 font-mono text-[11px] text-[#78958e] sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2"><RadioTower className="h-3.5 w-3.5 text-[#79f2c0]" />{backendStatus === 'local' ? 'explicit browser-local fallback' : ARCHIVE_DEMO ? 'explicit demo archive API' : 'archive API'} · full CRUD visible in the interface</span>
              <span className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5 text-[#f4b95f]" />validated numeric payload · battery constrained 0-100</span>
            </div>
            {createdArchives.length > 0 && (
              <div className="border-t border-white/10 px-5 py-3 font-mono text-[11px] text-[#79f2c0]">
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
