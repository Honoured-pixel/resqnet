import { ChangeEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CloudOff,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  ContactPreference,
  HazardType,
  IncidentCategory,
  IncidentDto,
  LocationSource,
} from '@resqnet/shared-types';
import {
  CreateSosIncidentFormInput,
  CreateSosIncidentInput,
  createSosIncidentSchema,
} from '@resqnet/validation';
import { CATEGORY_LABELS, cn } from '@resqnet/ui';
import { ApiClientError, apiRequest } from '@/lib/api-client';
import { webEnv } from '@/lib/env';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useAuthStore } from '@/stores/auth.store';
import { useOfflineSosStore } from '@/stores/offline-sos.store';
import { LocationPinPicker } from '@/components/map/LocationPinPicker';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

const ASSISTANCE_OPTIONS = [
  'Medical Aid / First Aid',
  'Emergency Evacuation / Rescue',
  'Clean Drinking Water',
  'Emergency Food Rations',
  'Temporary Safe Shelter',
  'Transportation Assistance',
];

const HAZARD_OPTIONS: Array<{ value: HazardType; label: string }> = [
  { value: HazardType.FLOOD, label: 'Flood' },
  { value: HazardType.EARTHQUAKE, label: 'Earthquake' },
  { value: HazardType.CYCLONE, label: 'Cyclone' },
  { value: HazardType.FIRE, label: 'Fire' },
  { value: HazardType.LANDSLIDE, label: 'Landslide' },
  { value: HazardType.HEATWAVE, label: 'Heatwave' },
  { value: HazardType.MEDICAL_EMERGENCY, label: 'Medical Emergency' },
  { value: HazardType.OTHER, label: 'Other Emergency' },
];

const ENV_HAZARD_CHIPS = [
  'Rising floodwater',
  'Structural damage',
  'Fire / heavy smoke',
  'Live power lines',
  'Gas / chemical leak',
  'Blocked road access',
];

export function SosFormPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const accessToken = useAuthStore((s) => s.accessToken);
  const { upsertDraft } = useOfflineSosStore();
  const { coordinates, isLocating, requestLocation } = useGeolocation();

  const initialCategoryParam = searchParams.get('category') as IncidentCategory | null;
  const initialCategory =
    initialCategoryParam && Object.values(IncidentCategory).includes(initialCategoryParam)
      ? initialCategoryParam
      : IncidentCategory.RESCUE;

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [serverError, setServerError] = useState<string | null>(null);
  const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<CreateSosIncidentFormInput, unknown, CreateSosIncidentInput>({
    resolver: zodResolver(createSosIncidentSchema),
    defaultValues: {
      idempotencyKey: crypto.randomUUID(),
      category: initialCategory,
      hazardType: HazardType.OTHER,
      title: '',
      description: '',
      location: {
        latitude: 19.076,
        longitude: 72.8777,
        source: LocationSource.MANUAL_PIN,
        addressText: '',
        landmark: '',
      },
      affectedPeopleCount: 1,
      immediateDanger: false,
      medicalUrgency: 'NONE',
      environmentalHazards: [],
      vulnerabilityContext: '',
      requiredAssistance: ['Emergency Evacuation / Rescue'],
      contactPreference: ContactPreference.ANY,
    },
  });

  useEffect(() => {
    if (coordinates) {
      setValue('location.latitude', coordinates.latitude);
      setValue('location.longitude', coordinates.longitude);
      setValue('location.accuracyMeters', coordinates.accuracyMeters ?? undefined);
      setValue('location.source', LocationSource.GPS);
    }
  }, [coordinates, setValue]);

  const category = watch('category');
  const hazardType = watch('hazardType') ?? HazardType.OTHER;
  const lat = watch('location.latitude');
  const lng = watch('location.longitude');
  const locSource = watch('location.source');
  const requiredAssistance = watch('requiredAssistance') ?? [];
  const environmentalHazards = watch('environmentalHazards') ?? [];
  const immediateDanger = watch('immediateDanger') ?? false;
  const medicalUrgency = watch('medicalUrgency') ?? 'NONE';

  const toggleArrayItem = (
    field: 'requiredAssistance' | 'environmentalHazards',
    value: string,
  ) => {
    const current = getValues(field) ?? [];
    const exists = current.includes(value);
    const next = exists ? current.filter((i) => i !== value) : [...current, value];
    setValue(field, next, { shouldValidate: true });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFileError('Only JPEG, PNG, or WebP images are supported.');
      setSelectedFile(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFileError('Photograph must be 5 MB or smaller.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  };

  const handleSaveOfflineDraft = () => {
    const values = getValues();
    const parsed = createSosIncidentSchema.safeParse({
      ...values,
      title: values.title?.trim() ? values.title : undefined,
      vulnerabilityContext: values.vulnerabilityContext?.trim()
        ? values.vulnerabilityContext
        : undefined,
    });

    if (!parsed.success) {
      setServerError(
        parsed.error.issues[0]?.message ?? 'Complete required fields before saving a draft.',
      );
      return;
    }

    upsertDraft(parsed.data, 'DRAFT');
    setOfflineNotice(
      'Draft saved locally on this device. It has NOT been submitted to the server yet.',
    );
  };

  const onSubmit = async (data: CreateSosIncidentInput) => {
    setServerError(null);
    setOfflineNotice(null);

    const cleanPayload: CreateSosIncidentInput = {
      ...data,
      title: data.title?.trim() ? data.title : undefined,
      vulnerabilityContext: data.vulnerabilityContext?.trim()
        ? data.vulnerabilityContext
        : undefined,
    };

    try {
      const created = await apiRequest<IncidentDto>('/incidents', {
        method: 'POST',
        body: JSON.stringify(cleanPayload),
      });

      if (selectedFile && accessToken) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        await fetch(`${webEnv.apiBaseUrl}/incidents/${created.id}/attachments`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
          credentials: 'include',
          body: formData,
        }).catch(() => undefined);
      }

      navigate(`/incidents/${created.id}`, {
        replace: true,
        state: { justSubmitted: true },
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.status < 500 && err.status !== 0) {
        setServerError(err.message);
        return;
      }

      // Network failure or server unavailable: save locally as PENDING_SYNC
      upsertDraft(
        {
          ...cleanPayload,
          location: { ...cleanPayload.location, source: LocationSource.OFFLINE_DRAFT },
        },
        'PENDING_SYNC',
        err instanceof Error ? err.message : 'Network unavailable',
      );
      setOfflineNotice(
        'Connection unavailable: your SOS has been saved locally and queued for automatic sync. It is NOT yet confirmed by the server.',
      );
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge tone="red" className="mb-1.5">
            SOS Emergency Intake
          </Badge>
          <h1 className="text-2xl font-bold text-ink-primary">
            Submit Emergency Assistance Request
          </h1>
          <p className="text-sm text-ink-secondary">
            Priority is calculated transparently from danger, medical urgency, and people affected.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => navigate('/incidents')}>
          View My SOS & Drafts
        </Button>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { num: 1 as const, label: '1. Category & Details' },
          { num: 2 as const, label: '2. Pin Location' },
          { num: 3 as const, label: '3. Urgency & Submit' },
        ].map((item) => (
          <button
            key={item.num}
            type="button"
            onClick={() => setStep(item.num)}
            className={cn(
              'rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors',
              step === item.num
                ? 'border-emergency bg-emergency text-white'
                : step > item.num
                  ? 'border-red-200 bg-emergency-soft text-emergency-dark'
                  : 'border-slate-200 bg-white text-ink-secondary',
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {serverError && (
        <Alert variant="emergency" className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-emergency" />
          <span>{serverError}</span>
        </Alert>
      )}

      {offlineNotice && (
        <Alert variant="warning" className="space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <CloudOff className="h-4 w-4" />
            <span>Saved Locally Only — Pending Server Confirmation</span>
          </div>
          <p>{offlineNotice}</p>
          <Button size="sm" variant="outline" onClick={() => navigate('/incidents')}>
            Open Offline Sync Queue
          </Button>
        </Alert>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        {step === 1 && (
          <Card>
            <CardHeader>
              <CardTitle>Emergency Category & Situation</CardTitle>
              <CardDescription>
                Provide concise details so coordinators can verify and dispatch accurately.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="space-y-2">
                <Label>Emergency Category</Label>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {Object.values(IncidentCategory).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setValue('category', cat)}
                      className={cn(
                        'rounded-xl border p-3 text-left text-xs font-semibold transition-colors',
                        category === cat
                          ? 'border-emergency bg-emergency-soft text-emergency-dark'
                          : 'border-slate-200 bg-white text-ink-primary hover:bg-surface-secondary',
                      )}
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sos-hazard">Disaster / Hazard Type</Label>
                  <select
                    id="sos-hazard"
                    value={hazardType}
                    onChange={(e) => setValue('hazardType', e.target.value as HazardType)}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-ink-primary focus:border-emergency focus:outline-none"
                  >
                    {HAZARD_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sos-title">Short Headline (Optional)</Label>
                  <Input
                    id="sos-title"
                    placeholder="e.g., Family stranded on 2nd floor"
                    {...register('title')}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sos-desc">Incident Description</Label>
                <textarea
                  id="sos-desc"
                  rows={4}
                  placeholder="Describe what happened, access conditions, and immediate needs..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-ink-primary placeholder:text-slate-400 focus:border-emergency focus:outline-none focus:ring-2 focus:ring-emergency/20"
                  {...register('description')}
                />
                {errors.description && (
                  <p className="text-xs font-medium text-priority-critical">
                    {errors.description.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label>Required Assistance</Label>
                <div className="flex flex-wrap gap-2">
                  {ASSISTANCE_OPTIONS.map((item) => {
                    const active = requiredAssistance.includes(item);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleArrayItem('requiredAssistance', item)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                          active
                            ? 'border-emergency bg-emergency text-white'
                            : 'border-slate-200 bg-white text-ink-secondary hover:bg-surface-secondary',
                        )}
                      >
                        {active && <Check className="h-3.5 w-3.5" />}
                        {item}
                      </button>
                    );
                  })}
                </div>
                {errors.requiredAssistance && (
                  <p className="text-xs font-medium text-priority-critical">
                    {errors.requiredAssistance.message}
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <Button type="button" onClick={() => setStep(2)}>
                  Next: Location
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 2 && (
          <Card>
            <CardHeader>
              <CardTitle>Emergency Location</CardTitle>
              <CardDescription>
                Exact coordinates are restricted to authorized responders and coordinators.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <LocationPinPicker
                latitude={lat}
                longitude={lng}
                source={locSource}
                isLocating={isLocating}
                onUseGps={requestLocation}
                onChange={({ latitude, longitude, source }) => {
                  setValue('location.latitude', latitude, { shouldValidate: true });
                  setValue('location.longitude', longitude, { shouldValidate: true });
                  setValue('location.source', source);
                }}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sos-address">Street / Area / Building</Label>
                  <Input
                    id="sos-address"
                    placeholder="e.g., 14 River Road, Ward 4"
                    {...register('location.addressText')}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sos-landmark">Nearby Landmark</Label>
                  <Input
                    id="sos-landmark"
                    placeholder="e.g., Near Central Bridge"
                    {...register('location.landmark')}
                  />
                </div>
              </div>

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>
                <Button type="button" onClick={() => setStep(3)}>
                  Next: Urgency & Submit
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {step === 3 && (
          <Card>
            <CardHeader>
              <CardTitle>Urgency Assessment & Supporting Details</CardTitle>
              <CardDescription>
                Structured answers help calculate an accurate initial emergency priority.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sos-people">Number of Affected People</Label>
                  <Input
                    id="sos-people"
                    type="number"
                    min={1}
                    max={10000}
                    {...register('affectedPeopleCount')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sos-med">Medical Urgency</Label>
                  <select
                    id="sos-med"
                    value={medicalUrgency}
                    onChange={(e) =>
                      setValue(
                        'medicalUrgency',
                        e.target.value as CreateSosIncidentInput['medicalUrgency'],
                      )
                    }
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-ink-primary focus:border-emergency focus:outline-none"
                  >
                    <option value="NONE">None — No active injuries</option>
                    <option value="MODERATE">Moderate — Minor injuries / medication needed</option>
                    <option value="SEVERE">Severe — Serious trauma or distress</option>
                    <option value="LIFE_THREATENING">
                      Life-Threatening — Critical medical emergency
                    </option>
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-red-200 bg-emergency-soft/50 p-4">
                <input
                  type="checkbox"
                  checked={immediateDanger}
                  onChange={(e) => setValue('immediateDanger', e.target.checked)}
                  className="mt-1 h-4 w-4 accent-emergency"
                />
                <div>
                  <p className="text-sm font-semibold text-emergency-dark">
                    Immediate Physical Danger Present
                  </p>
                  <p className="text-xs text-ink-secondary">
                    Check if people face imminent danger (rising water, active fire, structural
                    collapse, or trapped persons).
                  </p>
                </div>
              </label>

              <div className="space-y-2">
                <Label>Environmental Hazards (Optional)</Label>
                <div className="flex flex-wrap gap-2">
                  {ENV_HAZARD_CHIPS.map((hz) => {
                    const active = environmentalHazards.includes(hz);
                    return (
                      <button
                        key={hz}
                        type="button"
                        onClick={() => toggleArrayItem('environmentalHazards', hz)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                          active
                            ? 'border-priority-high bg-orange-50 text-priority-high'
                            : 'border-slate-200 bg-white text-ink-secondary',
                        )}
                      >
                        {hz}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="sos-vuln">
                    Accessibility / Vulnerability Info (Voluntary)
                  </Label>
                  <Input
                    id="sos-vuln"
                    placeholder="e.g., Elderly resident, infant, mobility aid"
                    {...register('vulnerabilityContext')}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="sos-contact">Preferred Contact Method</Label>
                  <select
                    id="sos-contact"
                    {...register('contactPreference')}
                    className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-ink-primary focus:border-emergency focus:outline-none"
                  >
                    <option value={ContactPreference.ANY}>Any Available Channel</option>
                    <option value={ContactPreference.PHONE}>Phone Call</option>
                    <option value={ContactPreference.IN_APP}>In-App Updates</option>
                    <option value={ContactPreference.SMS_FALLBACK}>SMS Fallback</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sos-photo">Supporting Photograph (Optional, max 5MB)</Label>
                <div className="flex items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-surface-secondary p-3">
                  <Camera className="h-5 w-5 text-emergency" />
                  <input
                    id="sos-photo"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="text-xs text-ink-secondary"
                  />
                </div>
                {fileError && (
                  <p className="text-xs font-medium text-priority-critical">{fileError}</p>
                )}
                {selectedFile && (
                  <p className="text-xs text-status-success">
                    Ready to upload: {selectedFile.name} ({Math.round(selectedFile.size / 1024)} KB)
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </Button>

                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" onClick={handleSaveOfflineDraft}>
                    <CloudOff className="h-4 w-4" />
                    Save Offline Draft
                  </Button>
                  <Button type="submit" size="lg" disabled={isSubmitting}>
                    <ShieldAlert className="h-4 w-4" />
                    {isSubmitting ? 'Submitting SOS...' : 'Submit Emergency SOS'}
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </form>
    </div>
  );
}
