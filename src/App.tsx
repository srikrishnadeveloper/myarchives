import { useState, useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Separator } from '@/components/ui/separator'
import { Toaster } from '@/components/ui/toaster'
import { useToast } from '@/hooks/use-toast'
import { Loader2, Send, Database, Trash2, RefreshCw, ShieldCheck } from 'lucide-react'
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

interface ArchiveRecord {
  id: string
  number: number
  timestamp: string
  created_at: string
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
const API_BASE_URL = configuredApiBaseUrl === 'same-origin'
  ? ''
  : (configuredApiBaseUrl ?? 'https://myarchives-backend.onrender.com').replace(/\/$/, '')
const ARCHIVE_DEMO = import.meta.env.VITE_ARCHIVE_DEMO === 'true'

function App() {
  const [isLoading, setIsLoading] = useState(false)
  const [createdArchives, setCreatedArchives] = useState<string[]>([])
  const [archiveFeed, setArchiveFeed] = useState<ArchiveRecord[]>([])
  const [feedLoading, setFeedLoading] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [backendStatus, setBackendStatus] = useState<'checking' | 'online' | 'offline'>('checking')
  const { toast } = useToast()
  
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
    reset
  } = useForm<ArchiveFormData>({
    defaultValues: {
      number: 99.8,
      source: 'temperature_sensor',
      location: 'server_room',
      unit: 'celsius',
      device_id: 'temp_001',
      battery_level: 85,
      calibrated: true,
      updated: true
    }
  })

  const calibratedValue = watch('calibrated')
  const updatedValue = watch('updated')

  const loadArchives = async () => {
    setFeedLoading(true)
    try {
      const response = await fetch(`${API_BASE_URL}/api/archives`, {
        headers: { 'Accept': 'application/json' },
        cache: 'no-cache'
      })
      if (!response.ok) throw new Error(`Archive feed returned ${response.status}`)
      const data = await response.json()
      setArchiveFeed(Array.isArray(data.data) ? data.data.slice(0, 6) : [])
    } catch (error) {
      console.error('Failed to load archive feed:', error)
    } finally {
      setFeedLoading(false)
    }
  }

  const deleteArchive = async (id: string) => {
    setDeletingId(id)
    try {
      const response = await fetch(`${API_BASE_URL}/api/archives/${id}`, { method: 'DELETE' })
      if (!response.ok) throw new Error(`Delete returned ${response.status}`)
      toast({ title: 'Archive deleted', description: id, duration: 3500 })
      await loadArchives()
    } catch (error) {
      toast({ title: 'Delete failed', description: error instanceof Error ? error.message : 'Unknown error', variant: 'destructive' })
    } finally {
      setDeletingId(null)
    }
  }

  // Check backend health on component mount
  useEffect(() => {
    const checkBackendHealth = async () => {
      try {
        console.log('Checking backend health at:', `${API_BASE_URL}/health`)
        
        const response = await fetch(`${API_BASE_URL}/health`, {
          method: 'GET',
          headers: { 
            'Content-Type': 'application/json',
            'Accept': 'application/json'
          },
          mode: 'cors', // Explicitly set CORS mode
          cache: 'no-cache'
        })
        
        console.log('Health check response status:', response.status)
        
        if (response.ok) {
          setBackendStatus('online')
          console.log('Backend is online!')
          void loadArchives()
        } else {
          console.log('Backend responded with error status:', response.status)
          setBackendStatus('offline')
        }
      } catch (error) {
        console.error('Backend health check failed:', error)
        console.error('Error details:', {
          name: error.name,
          message: error.message,
          stack: error.stack
        })
        setBackendStatus('offline')
      }
    }

    checkBackendHealth()
    
    // Also check every 30 seconds to keep status updated
    const healthCheckInterval = setInterval(checkBackendHealth, 30000)
    
    return () => clearInterval(healthCheckInterval)
  }, [])

  const submitArchiveData = async (data: ArchiveFormData) => {
    setIsLoading(true)
    
    try {
      const payload = {
        number: Number(data.number),
        metadata: {
          source: data.source,
          location: data.location,
          unit: data.unit,
          device_id: data.device_id,
          ...(data.battery_level !== undefined && !Number.isNaN(data.battery_level) ? { battery_level: Number(data.battery_level) } : {}),
          calibrated: data.calibrated,
          updated: data.updated
        }
      }

      console.log('Sending payload:', payload)
      console.log('Submitting to URL:', `${API_BASE_URL}/api/archives`)

      const response = await fetch(`${API_BASE_URL}/api/archives`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        mode: 'cors', // Explicitly set CORS mode
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000), // 30 second timeout
      })

      const responseData = await response.json()

      if (!response.ok) {
        // Handle different error types
        let errorMessage = 'Failed to submit data'
        
        if (response.status === 400) {
          errorMessage = `Validation Error: ${responseData.error || responseData.message || 'Invalid data provided'}`
          if (responseData.errors) {
            errorMessage += `\nDetails: ${JSON.stringify(responseData.errors, null, 2)}`
          }
        } else if (response.status === 404) {
          errorMessage = `Endpoint not found: Please check if the server is running on ${API_BASE_URL}`
        } else if (response.status === 500) {
          errorMessage = `Server Error: ${responseData.error || responseData.message || 'Internal server error'}`
        } else if (response.status >= 400) {
          errorMessage = `HTTP ${response.status}: ${responseData.error || responseData.message || response.statusText}`
        }

        throw new Error(errorMessage)
      }

      // Success notification - expecting 201 status code for created archives
      const archiveId = responseData.data?.id || 'Unknown ID'
      
      // Add to created archives list
      setCreatedArchives(prev => [archiveId, ...prev.slice(0, 4)]) // Keep last 5
      
      toast({
        title: "✅ Archive Created Successfully!",
        description: `New archive created with ID: ${archiveId}`,
        duration: 7000,
      })

      console.log('Success response:', responseData)
      await loadArchives()

    } catch (error) {
      console.error('Error submitting archive data:', error)
      
      let errorMessage = 'Unknown error occurred'
      
      if (error instanceof TypeError && error.message.includes('fetch')) {
        errorMessage = `Network Error: Cannot connect to ${API_BASE_URL}. Please ensure the backend server is running.`
      } else if (error instanceof Error) {
        if (error.name === 'AbortError') {
          errorMessage = 'Request timeout: The server took too long to respond. Please try again.'
        } else if (error.message.includes('CORS')) {
          errorMessage = 'CORS Error: Backend server needs to allow requests from this origin.'
        } else {
          errorMessage = error.message
        }
      }

      toast({
        title: "❌ Error",
        description: errorMessage,
        variant: "destructive",
        duration: 10000,
      })
    } finally {
      setIsLoading(false)
    }
  }

  const testConnection = async () => {
    try {
      console.log('Testing connection to:', `${API_BASE_URL}/health`)
      const response = await fetch(`${API_BASE_URL}/health`, {
        method: 'GET',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        mode: 'cors',
        cache: 'no-cache'
      })
      
      const data = await response.text()
      console.log('Test response:', response.status, data)
      
      toast({
        title: response.ok ? "✅ Connection Test Successful!" : "❌ Connection Test Failed",
        description: `Status: ${response.status} - ${response.statusText}`,
        variant: response.ok ? "default" : "destructive",
        duration: 5000,
      })
    } catch (error) {
      console.error('Connection test failed:', error)
      toast({
        title: "❌ Connection Test Failed",
        description: `Error: ${error.message}`,
        variant: "destructive",
        duration: 5000,
      })
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-2xl">
        <CardHeader className="text-center">
          <CardTitle className="text-3xl font-bold text-gray-800 flex items-center justify-center gap-2">
            <Database className="h-8 w-8 text-indigo-600" />
            MyArchives sensor intake
          </CardTitle>
          <CardDescription className="text-lg">
            Validate, submit and inspect telemetry archive entries through a real API workflow
          </CardDescription>
          
          {/* Backend Status Indicator */}
          <div className="flex items-center justify-center gap-2 mt-2">
            <div className={`w-2 h-2 rounded-full ${
              backendStatus === 'online' ? 'bg-green-500' : 
              backendStatus === 'offline' ? 'bg-red-500' : 
              'bg-yellow-500'
            }`}></div>
            <span className={`text-sm font-medium ${
              backendStatus === 'online' ? 'text-green-600' : 
              backendStatus === 'offline' ? 'text-red-600' : 
              'text-yellow-600'
            }`}>
              {ARCHIVE_DEMO ? 'Demo API' : 'Backend'} {backendStatus === 'checking' ? 'Checking...' : backendStatus === 'online' ? 'Online' : 'Offline'}
            </span>
            {backendStatus === 'offline' && (
              <Button
                variant="outline"
                size="sm"
                onClick={testConnection}
                className="ml-2 text-xs"
              >
                Test Connection
              </Button>
            )}
          </div>
        </CardHeader>
        
        <CardContent>
          <form onSubmit={handleSubmit(submitArchiveData)} className="space-y-6">
            {/* Number Input */}
            <div className="space-y-2">
              <Label htmlFor="number" className="text-base font-semibold">
                Number Value *
              </Label>
              <Input
                id="number"
                type="number"
                step="0.1"
                placeholder="99.8"
                {...register('number', {
                  required: 'Number is required',
                  min: { value: 0, message: 'Number must be positive' },
                  valueAsNumber: true
                })}
                className={errors.number ? 'border-red-500' : ''}
              />
              {errors.number && (
                <p className="text-sm text-red-600">{errors.number.message}</p>
              )}
            </div>

            <Separator />

            {/* Metadata Section */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-gray-700 mb-4">Metadata</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="source" className="text-sm font-medium">
                    Source *
                  </Label>
                  <Input
                    id="source"
                    placeholder="temperature_sensor"
                    {...register('source', { required: 'Source is required' })}
                    className={errors.source ? 'border-red-500' : ''}
                  />
                  {errors.source && (
                    <p className="text-sm text-red-600">{errors.source.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="location" className="text-sm font-medium">
                    Location *
                  </Label>
                  <Input
                    id="location"
                    placeholder="server_room"
                    {...register('location', { required: 'Location is required' })}
                    className={errors.location ? 'border-red-500' : ''}
                  />
                  {errors.location && (
                    <p className="text-sm text-red-600">{errors.location.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="unit" className="text-sm font-medium">
                    Unit *
                  </Label>
                  <Input
                    id="unit"
                    placeholder="celsius"
                    {...register('unit', { required: 'Unit is required' })}
                    className={errors.unit ? 'border-red-500' : ''}
                  />
                  {errors.unit && (
                    <p className="text-sm text-red-600">{errors.unit.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="device_id" className="text-sm font-medium">
                    Device ID *
                  </Label>
                  <Input
                    id="device_id"
                    placeholder="temp_001"
                    {...register('device_id', { required: 'Device ID is required' })}
                    className={errors.device_id ? 'border-red-500' : ''}
                  />
                  {errors.device_id && (
                    <p className="text-sm text-red-600">{errors.device_id.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="battery_level" className="text-sm font-medium">
                    Battery Level (%)
                  </Label>
                  <Input
                    id="battery_level"
                    type="number"
                    min="0"
                    max="100"
                    placeholder="85"
                    {...register('battery_level', {
                      min: { value: 0, message: 'Battery level must be 0 or higher' },
                      max: { value: 100, message: 'Battery level must be 100 or lower' },
                      valueAsNumber: true
                    })}
                    className={errors.battery_level ? 'border-red-500' : ''}
                  />
                  {errors.battery_level && (
                    <p className="text-sm text-red-600">{errors.battery_level.message}</p>
                  )}
                </div>
              </div>

              {/* Checkboxes */}
              <div className="flex flex-col sm:flex-row gap-6 pt-4">
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="calibrated"
                    checked={calibratedValue}
                    onCheckedChange={(checked) => setValue('calibrated', !!checked)}
                  />
                  <Label htmlFor="calibrated" className="text-sm font-medium cursor-pointer">
                    Calibrated
                  </Label>
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="updated"
                    checked={updatedValue}
                    onCheckedChange={(checked) => setValue('updated', !!checked)}
                  />
                  <Label htmlFor="updated" className="text-sm font-medium cursor-pointer">
                    Updated
                  </Label>
                </div>
              </div>
            </div>

            <Separator />

            {/* Submit Button */}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                type="submit"
                disabled={isLoading || backendStatus === 'offline'}
                className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 px-6 rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                size="lg"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Submitting...
                  </>
                ) : backendStatus === 'offline' ? (
                  'Backend Offline'
                ) : (
                  <>
                    <Send className="mr-2 h-4 w-4" />
                    Submit to Archive
                  </>
                )}
              </Button>
              
              <Button
                type="button"
                variant="outline"
                onClick={() => reset()}
                disabled={isLoading}
                className="sm:w-auto"
                size="lg"
              >
                Reset Form
              </Button>
            </div>
          </form>

          <div className="mt-6 p-4 bg-gray-50 rounded-lg">
            <p className="text-sm text-gray-600 text-center">
              <strong>Endpoint:</strong> <code>POST {API_BASE_URL || window.location.origin}/api/archives</code>
            </p>
          </div>

          {/* Live archive feed */}
          <div className="mt-6 rounded-lg border bg-white/70 p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-gray-800">Live archive feed</h4>
                <p className="text-xs text-gray-500">Newest records returned by GET /api/archives</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={loadArchives} disabled={feedLoading}>
                <RefreshCw className={`mr-2 h-3.5 w-3.5 ${feedLoading ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
            </div>
            {archiveFeed.length === 0 ? (
              <p className="rounded bg-gray-50 p-3 text-center text-xs text-gray-500">{feedLoading ? 'Loading archive records…' : 'No archive records loaded yet'}</p>
            ) : (
              <div className="space-y-2">
                {archiveFeed.map((archive) => (
                  <div key={archive.id} className="grid grid-cols-[1fr_auto] items-center gap-3 rounded-lg border bg-gray-50 px-3 py-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-mono text-sm font-semibold text-indigo-700">{archive.number}{archive.metadata?.unit ? ` ${archive.metadata.unit}` : ''}</span>
                        <span className="truncate text-xs font-medium text-gray-700">{archive.metadata?.device_id ?? 'unknown-device'}</span>
                        <span className="text-xs text-gray-500">{archive.metadata?.location ?? 'unknown-location'}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-500">
                        <span className="font-mono">{archive.id}</span>
                        <span>{new Date(archive.created_at).toLocaleTimeString()}</span>
                        {archive.metadata?.battery_level !== undefined && <span>{archive.metadata.battery_level}% battery</span>}
                        {archive.metadata?.calibrated && <span>calibrated</span>}
                      </div>
                    </div>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => deleteArchive(archive.id)} disabled={deletingId === archive.id}>
                      {deletingId === archive.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                      <span className="sr-only">Delete {archive.id}</span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {createdArchives.length > 0 && (
              <p className="mt-3 text-xs text-green-700">
                Created this session: <span className="font-mono">{createdArchives.join(', ')}</span>
              </p>
            )}
          </div>

        </CardContent>
      </Card>
      
      <Toaster />
    </div>
  )
}

export default App
