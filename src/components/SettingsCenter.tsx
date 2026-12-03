import { useEffect, useState } from 'react';
import {
  Bot,
  Cpu,
  MessageSquare,
  Shield,
  Sliders,
  Volume2,
  FolderLock,
  Globe,
  Image as ImageIcon,
  Brain,
  Workflow,
  Keyboard,
  DatabaseBackup,
  Palette,
  CheckCircle2,
  RefreshCw,
  Trash2,
  PlugZap,
  Send,
  Pencil,
  Check,
  X,
  Music,
  Upload,
  Lock,
  Sparkles,
} from 'lucide-react';
import type {
  CustomAssistant,
  DynamicGeminiModel,
  SettingsSection,
  UserProfile,
  WorkspaceSettings,
} from '../types/sentex';
import { VoiceStudio, type SharedVoiceController } from './VoiceStudio';
import { backgroundAudioEngine, type BackgroundAudioSnapshot } from '../lib/audioEngine';
import { compressReferenceImageToDataUrl } from './OnboardingModal';
import {
  getDesktopAutoStart,
  isDesktopAppEnvironment,
  setDesktopAutoStart,
} from '../lib/commandExecutor';

interface SettingsCenterProps {
  initialSection?: SettingsSection;
  profile: UserProfile;
  settings: WorkspaceSettings;
  assistants: CustomAssistant[];
  selectedGeminiModel: string;
  onSelectGeminiModel: (modelId: string) => void;
  dynamicGeminiModels: DynamicGeminiModel[];
  loadingGeminiModels: boolean;
  geminiModelsError: string | null;
  onRefreshGeminiModels: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onUpdateSettings: (patch: Partial<WorkspaceSettings>) => Promise<void>;
  onCreateAssistant: (assistant: {
    name: string;
    providerName: string;
    modelId: string;
    baseUrl: string;
    modelType: CustomAssistant['modelType'];
    apiKey: string;
  }) => Promise<void>;
  onActivateAssistant: (id: string | null) => Promise<void>;
  onDeleteAssistant: (id: string) => Promise<void>;
  onSendWhatsAppCommand: (senderNumber: string, text: string) => Promise<void>;
  onExportBackup: () => void;
  onLogEvent: (action: string, detail: string) => void;
  onReopenOnboarding?: () => void;
  onLockConfigured?: () => void;
  onLockNow?: () => void;
  voice: SharedVoiceController;
}

const SECTION_NAV: Array<{
  id: SettingsSection;
  label: string;
  icon: typeof Sliders;
}> = [
  { id: 'general', label: '1. General Settings', icon: Sliders },
  { id: 'create_assistant', label: '2. Create Your Assistant', icon: Bot },
  { id: 'model_manager', label: '3. AI Model Manager', icon: Cpu },
  { id: 'gemini_models', label: '4. Gemini Models (Live API)', icon: PlugZap },
  { id: 'api_providers', label: '5. API Providers', icon: Globe },
  { id: 'voice_settings', label: '6. Voice Settings', icon: Volume2 },
  { id: 'connect_whatsapp', label: '7. Connect WhatsApp', icon: MessageSquare },
  { id: 'computer_permissions', label: '8. Computer Permissions', icon: Shield },
  { id: 'browser_permissions', label: '9. Browser Permissions', icon: Globe },
  { id: 'gallery_permissions', label: '10. Gallery & Media', icon: ImageIcon },
  { id: 'memory_management', label: '11. Memory Management', icon: Brain },
  { id: 'automation_settings', label: '12. Automation Settings', icon: Workflow },
  { id: 'security_privacy', label: '13. Security & Privacy', icon: FolderLock },
  { id: 'keyboard_shortcuts', label: '14. Keyboard Shortcuts', icon: Keyboard },
  { id: 'backup_restore', label: '15. Backup & Restore', icon: DatabaseBackup },
  { id: 'appearance_themes', label: '16. Appearance & Themes', icon: Palette },
];

export function SettingsCenter({
  initialSection = 'create_assistant',
  profile,
  settings,
  assistants,
  selectedGeminiModel,
  onSelectGeminiModel,
  dynamicGeminiModels,
  loadingGeminiModels,
  geminiModelsError,
  onRefreshGeminiModels,
  onUpdateProfile,
  onUpdateSettings,
  onCreateAssistant,
  onActivateAssistant,
  onDeleteAssistant,
  onSendWhatsAppCommand,
  onExportBackup,
  onLogEvent,
  onReopenOnboarding,
  onLockConfigured,
  onLockNow,
  voice,
}: SettingsCenterProps) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(initialSection);
  const [audioSnap, setAudioSnap] = useState<BackgroundAudioSnapshot>(
    backgroundAudioEngine.getSnapshot()
  );
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [refImgError, setRefImgError] = useState<string | null>(null);
  const [desktopAutoStart, setDesktopAutoStartState] = useState(
    Boolean(profile.autoStartPcRuntime)
  );
  const [lockPinInput, setLockPinInput] = useState('');
  const [lockBusy, setLockBusy] = useState(false);
  const [lockStatusMsg, setLockStatusMsg] = useState<string | null>(null);

  const inDesktop = isDesktopAppEnvironment();

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    const unsub = backgroundAudioEngine.subscribe(setAudioSnap);
    if (inDesktop) {
      void getDesktopAutoStart().then(setDesktopAutoStartState);
    }
    return () => unsub();
  }, [inDesktop]);

  // Create Your Assistant form state
  const [asstName, setAsstName] = useState('');
  const [providerName, setProviderName] = useState('OpenAI Compatible');
  const [modelId, setModelId] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [apiKey, setApiKey] = useState('');
  const [modelType, setModelType] = useState<CustomAssistant['modelType']>('chat');
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testingConn, setTestingConn] = useState(false);
  const [savingAsst, setSavingAsst] = useState(false);

  // WhatsApp Simple Setup (No OTP) state
  const trustedNumbers = settings.whatsappTrustedNumbers || [];
  const monitoringEnabled = Boolean(settings.whatsappMonitoringEnabled);
  const [waNumberInput, setWaNumberInput] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [waInfo, setWaInfo] = useState<string | null>(null);
  const [waError, setWaError] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [waTestSender, setWaTestSender] = useState(trustedNumbers[0] || '');
  const [waCommandInput, setWaCommandInput] = useState('');
  const [waCloudStatus, setWaCloudStatus] = useState<{
    checked: boolean;
    cloudApiConfigured: boolean;
    reason: string;
  }>({ checked: false, cloudApiConfigured: false, reason: 'Checking server webhook status...' });

  useEffect(() => {
    if (!waTestSender && trustedNumbers.length > 0) {
      setWaTestSender(trustedNumbers[0]);
    }
  }, [trustedNumbers, waTestSender]);

  useEffect(() => {
    if (activeSection !== 'connect_whatsapp') return;
    let active = true;
    void fetch('/api/whatsapp/status')
      .then((r) => r.json())
      .then((d: { cloudApiConfigured?: boolean; reason?: string }) => {
        if (!active) return;
        setWaCloudStatus({
          checked: true,
          cloudApiConfigured: Boolean(d.cloudApiConfigured),
          reason:
            d.reason ||
            'Live Meta WhatsApp Cloud API requires server credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID).',
        });
      })
      .catch(() => {
        if (!active) return;
        setWaCloudStatus({
          checked: true,
          cloudApiConfigured: false,
          reason: 'Unable to check WhatsApp Cloud API status right now.',
        });
      });
    return () => {
      active = false;
    };
  }, [activeSection]);

  const activeCustom = assistants.find((a) => a.isActive);

  const handleUploadReferenceImage = async (file?: File) => {
    if (!file) return;
    setRefImgError(null);
    if (!file.type.startsWith('image/')) {
      setRefImgError('Please choose an image file (PNG, JPG, WebP).');
      return;
    }
    try {
      const compactUrl = await compressReferenceImageToDataUrl(file);
      await onUpdateProfile({
        referenceImageDataUrl: compactUrl,
        referenceImageName: file.name,
      });
      onLogEvent('Personal Reference Image Updated', file.name);
    } catch {
      setRefImgError('Could not process that image file.');
    }
  };

  const handleUploadAudioFile = async (file?: File) => {
    if (!file) return;
    setAudioNotice(null);
    const res = await backgroundAudioEngine.importUserAudioFile(file);
    if (!res.ok) {
      setAudioNotice(res.error || 'Could not load audio file.');
      return;
    }
    await onUpdateProfile({
      musicEnabled: true,
      musicVolume: backgroundAudioEngine.getSnapshot().volume,
    });
    setAudioNotice(`Loaded "${file.name}" for seamless background playback.`);
    onLogEvent('Background Soundtrack Loaded', file.name);
  };

  const handleEnableAppLock = async () => {
    setLockStatusMsg(null);
    const clean = lockPinInput.trim();
    if (clean.length < 4 || clean.length > 64) {
      setLockStatusMsg('PIN / Passphrase must be between 4 and 64 characters.');
      return;
    }
    setLockBusy(true);
    try {
      const res = await fetch('/api/security/lock/hash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: clean }),
      });
      const data = (await res.json()) as { hash?: string; error?: string };
      if (!res.ok || !data.hash) {
        setLockStatusMsg(data.error || 'Failed to configure App Lock.');
        return;
      }
      onLockConfigured?.();
      await onUpdateSettings({
        appLockEnabled: true,
        appLockHash: data.hash,
      });
      setLockPinInput('');
      setLockStatusMsg('Local App Lock enabled with Scrypt protection.');
      onLogEvent('App Lock Enabled', 'Scrypt passphrase configured');
    } catch {
      setLockStatusMsg('Could not reach SENTEX security endpoint.');
    } finally {
      setLockBusy(false);
    }
  };

  const handleDisableAppLock = async () => {
    setLockBusy(true);
    setLockStatusMsg(null);
    try {
      await onUpdateSettings({
        appLockEnabled: false,
        appLockHash: '',
      });
      setLockStatusMsg('App Lock disabled.');
      onLogEvent('App Lock Disabled', 'Workspace lock turned off');
    } finally {
      setLockBusy(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/custom-ai/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseUrl, modelId, apiKey }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      setTestResult({
        ok: Boolean(data.ok),
        msg: data.ok ? data.message || 'Connection verified!' : data.error || 'Connection failed',
      });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Test request failed',
      });
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asstName.trim() || !modelId.trim() || !baseUrl.trim()) return;
    setSavingAsst(true);
    try {
      await onCreateAssistant({
        name: asstName.trim(),
        providerName: providerName.trim(),
        modelId: modelId.trim(),
        baseUrl: baseUrl.trim(),
        modelType,
        apiKey: apiKey.trim(),
      });
      setAsstName('');
      setModelId('');
      setApiKey('');
      setTestResult({ ok: true, msg: 'Custom assistant created and activated.' });
    } finally {
      setSavingAsst(false);
    }
  };

  const normalizeWaNumber = (raw: string): string => {
    const trimmed = raw.trim();
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) return '';
    return `+${digits}`;
  };

  const handleSaveTrustedNumber = async () => {
    setWaError(null);
    setWaInfo(null);
    const normalized = normalizeWaNumber(waNumberInput);
    if (!normalized || normalized.length < 7 || normalized.length > 18) {
      setWaError('Please enter a valid WhatsApp number (e.g. +923001234567).');
      return;
    }
    if (trustedNumbers.includes(normalized)) {
      setWaError('This WhatsApp number is already saved in Trusted Numbers.');
      return;
    }
    const nextList = [...trustedNumbers, normalized];
    setWaBusy(true);
    try {
      await onUpdateSettings({
        whatsappTrustedNumbers: nextList,
        whatsappConnected: nextList.length > 0 && monitoringEnabled,
        whatsappPhone: nextList[0] || '',
      });
      setWaNumberInput('');
      setWaTestSender(normalized);
      setWaInfo(`${normalized} saved to Trusted Numbers.`);
      onLogEvent('WhatsApp Trusted Number Added', normalized);
    } finally {
      setWaBusy(false);
    }
  };

  const handleSaveEditedNumber = async (index: number) => {
    setWaError(null);
    setWaInfo(null);
    const normalized = normalizeWaNumber(editingValue);
    if (!normalized || normalized.length < 7 || normalized.length > 18) {
      setWaError('Please enter a valid WhatsApp number.');
      return;
    }
    const nextList = trustedNumbers.map((n, i) => (i === index ? normalized : n));
    setWaBusy(true);
    try {
      await onUpdateSettings({
        whatsappTrustedNumbers: Array.from(new Set(nextList)),
        whatsappPhone: nextList[0] || '',
      });
      setEditingIndex(null);
      setEditingValue('');
      setWaInfo(`Updated trusted number to ${normalized}.`);
      onLogEvent('WhatsApp Trusted Number Updated', normalized);
    } finally {
      setWaBusy(false);
    }
  };

  const handleRemoveTrustedNumber = async (index: number) => {
    setWaError(null);
    setWaInfo(null);
    const removed = trustedNumbers[index];
    const nextList = trustedNumbers.filter((_, i) => i !== index);
    setWaBusy(true);
    try {
      await onUpdateSettings({
        whatsappTrustedNumbers: nextList,
        whatsappConnected: nextList.length > 0 && monitoringEnabled,
        whatsappPhone: nextList[0] || '',
      });
      setWaInfo(`${removed} removed from Trusted Numbers.`);
      onLogEvent('WhatsApp Trusted Number Removed', removed);
    } finally {
      setWaBusy(false);
    }
  };

  const handleToggleCommandMonitoring = async () => {
    const nextState = !monitoringEnabled;
    setWaError(null);
    setWaInfo(null);
    setWaBusy(true);
    try {
      await onUpdateSettings({
        whatsappMonitoringEnabled: nextState,
        whatsappConnected: trustedNumbers.length > 0 && nextState,
      });
      setWaInfo(
        nextState
          ? 'Command Monitoring is now ON. Only saved Trusted Numbers can trigger SENTEX commands.'
          : 'Command Monitoring turned OFF.'
      );
      onLogEvent('WhatsApp Command Monitoring', nextState ? 'ON' : 'OFF');
    } finally {
      setWaBusy(false);
    }
  };

  const handleTestIncomingCommand = async () => {
    setWaError(null);
    setWaInfo(null);
    if (!waCommandInput.trim()) return;
    setWaBusy(true);
    try {
      const res = await fetch('/api/whatsapp/incoming-command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          senderNumber: waTestSender,
          messageText: waCommandInput,
          trustedNumbers,
          monitoringEnabled,
        }),
      });
      const data = (await res.json()) as {
        allowed?: boolean;
        senderNumber?: string;
        command?: string;
        error?: string;
      };
      if (!res.ok || !data.allowed) {
        setWaError(data.error || 'Command blocked by SENTEX Trusted Numbers policy.');
        onLogEvent('WhatsApp Command Blocked', `${waTestSender || 'unknown'}: ${data.error || 'Denied'}`);
        return;
      }
      await onSendWhatsAppCommand(data.senderNumber || waTestSender, data.command || waCommandInput);
      setWaInfo(`Executed command from trusted sender ${data.senderNumber}.`);
      setWaCommandInput('');
    } catch (err) {
      setWaError(err instanceof Error ? err.message : 'Failed to test command.');
    } finally {
      setWaBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left 16-Section Settings Index */}
      <div className="xl:col-span-4 sentex-panel rounded-2xl p-3 space-y-1 max-h-[720px] overflow-y-auto">
        <div className="px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
          SENTEX System Configuration
        </div>
        {SECTION_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors ${
                active
                  ? 'bg-[#D1FAE5] border border-[#6EE7B7] text-[#064E3B] font-semibold'
                  : 'text-[#375B49] hover:bg-[#E9F8EF] border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-700' : 'text-[#5A7F6C]'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right Active Settings Panel */}
      <div className="xl:col-span-8 sentex-panel rounded-2xl p-5 space-y-5">
        {/* 1. General Settings */}
        {activeSection === 'general' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-[#0F2D20]">General Settings</h3>
              {onReopenOnboarding && (
                <button
                  onClick={onReopenOnboarding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#BDE6CC] bg-[#F7FCF9] hover:border-[#34D399] text-xs font-medium text-[#065F46]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  Run Onboarding Setup
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#375B49]">Operator Display Name</label>
                <input
                  value={profile.displayName}
                  onChange={(e) => onUpdateProfile({ displayName: e.target.value })}
                  className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] focus:outline-none focus:border-[#34D399]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#375B49]">Workspace Name</label>
                <input
                  value={profile.workspaceName || 'LOCAL WORKSPACE'}
                  onChange={(e) => onUpdateProfile({ workspaceName: e.target.value })}
                  className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] focus:outline-none focus:border-[#34D399]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#375B49]">Primary Work Focus</label>
                <input
                  value={profile.workSummary || ''}
                  placeholder="e.g. Trading, coding, business automation"
                  onChange={(e) => onUpdateProfile({ workSummary: e.target.value })}
                  className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#375B49]">Tracked Interests</label>
                <input
                  value={profile.interests || ''}
                  placeholder="e.g. Gold XAU/USD, Lahore weather, AI tech"
                  onChange={(e) => onUpdateProfile({ interests: e.target.value })}
                  className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                />
              </div>
            </div>

            {/* Optional Personal Reference Image (strictly named Personal Reference Image) */}
            <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#0F2D20]">
                    Personal Reference Image (Optional)
                  </div>
                  <div className="text-[11px] text-[#4A6F5C]">
                    Upload, preview, replace, or delete an optional reference image for your workspace.
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  {profile.referenceImageDataUrl ? 'Replace' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleUploadReferenceImage(e.target.files?.[0])}
                  />
                </label>
              </div>
              {refImgError && <div className="text-xs text-red-700">{refImgError}</div>}
              {profile.referenceImageDataUrl && (
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={profile.referenceImageDataUrl}
                    alt="Personal Reference Image"
                    className="w-16 h-16 rounded-xl object-cover border border-[#6EE7B7]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs text-[#0F2D20] truncate">
                      {profile.referenceImageName || 'Personal Reference Image'}
                    </div>
                    <button
                      onClick={() =>
                        void onUpdateProfile({
                          referenceImageDataUrl: '',
                          referenceImageName: '',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-50 border border-red-300 text-[11px] text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              )}
            </div>

            {inDesktop && (
              <label className="flex items-center justify-between rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-3.5 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#0F2D20]">
                    Launch SENTEX Desktop Runtime on Windows Startup
                  </div>
                  <div className="text-[11px] text-[#4A6F5C]">
                    Automatically start integrated native PC control when Windows boots.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={desktopAutoStart}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setDesktopAutoStartState(next);
                    const res = await setDesktopAutoStart(next);
                    await onUpdateProfile({ autoStartPcRuntime: res.autoStartEnabled });
                  }}
                  className="accent-emerald-600"
                />
              </label>
            )}

            <p className="text-xs text-[#4A6F5C]">
              Active Assistant Engine:{' '}
              <span className="text-emerald-700 font-semibold">
                {activeCustom
                  ? `${activeCustom.name} (${activeCustom.providerName} · ${activeCustom.modelId})`
                  : 'Built-in SENTEX Gemini Engine (Default)'}
              </span>
            </p>
          </div>
        )}

        {/* 2. Create Your Assistant */}
        {activeSection === 'create_assistant' && (
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0F2D20]">
                Create Your Assistant — Custom AI Models
              </h3>
              <p className="text-xs text-[#4A6F5C] mt-0.5">
                Built-in Gemini is active by default. Adding a custom assistant activates it automatically; removing all custom assistants restores default Gemini.
              </p>
            </div>

            <form onSubmit={handleSaveAssistant} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#375B49]">Assistant Name</label>
                  <input
                    required
                    placeholder="e.g. SENTEX Coder Pro"
                    value={asstName}
                    onChange={(e) => setAsstName(e.target.value)}
                    className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#375B49]">Provider Name</label>
                  <input
                    required
                    placeholder="e.g. OpenAI, Groq, OpenRouter, Ollama"
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#375B49]">Model ID</label>
                  <input
                    required
                    placeholder="e.g. gpt-4o, llama-3.3-70b-versatile"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#375B49]">Model Type</label>
                  <select
                    value={modelType}
                    onChange={(e) => setModelType(e.target.value as CustomAssistant['modelType'])}
                    className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] focus:outline-none focus:border-[#34D399]"
                  >
                    <option value="chat">Chat &amp; Assistant</option>
                    <option value="reasoning">Deep Reasoning</option>
                    <option value="coding">Developer &amp; Coding</option>
                    <option value="vision">Vision &amp; Multimodal</option>
                    <option value="voice">Voice / Audio</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#375B49]">Provider Base URL</label>
                  <input
                    required
                    placeholder="https://api.openai.com/v1"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#375B49]">Provider API Key (Encrypted on Server)</label>
                  <input
                    type="password"
                    placeholder="sk-..."
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                  />
                </div>
              </div>

              {testResult && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs ${
                    testResult.ok
                      ? 'bg-emerald-50 border border-emerald-300 text-emerald-800'
                      : 'bg-red-50 border border-red-300 text-red-700'
                  }`}
                >
                  {testResult.msg}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testingConn || !baseUrl || !modelId}
                  className="px-4 py-2 rounded-lg border border-[#BDE6CC] bg-[#F7FCF9] hover:border-[#34D399] text-xs font-medium text-[#065F46] disabled:opacity-50"
                >
                  {testingConn ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="submit"
                  disabled={savingAsst || !asstName || !modelId}
                  className="px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold disabled:opacity-50"
                >
                  {savingAsst ? 'Saving...' : 'Create & Set as Active Assistant'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 3. AI Model Manager */}
        {activeSection === 'model_manager' && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">
              AI Model Manager &amp; Switching
            </h3>

            {/* Default Gemini Card */}
            <div
              className={`rounded-xl p-4 border space-y-3 ${
                !activeCustom
                  ? 'bg-[#E9F8EF] border-[#34D399]'
                  : 'bg-[#F7FCF9] border-[#CBEAD7]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[#0F2D20]">
                    SENTEX Built-in Gemini (Default)
                  </div>
                  <div className="text-[11px] text-[#4A6F5C]">
                    Active Model: <span className="text-emerald-700 font-mono font-semibold">{selectedGeminiModel}</span> · Auto 503 fallback enabled
                  </div>
                </div>
                {!activeCustom ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" /> Active
                  </span>
                ) : (
                  <button
                    onClick={() => onActivateAssistant(null)}
                    className="px-3 py-1.5 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold"
                  >
                    Switch to Gemini
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
                  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
                  { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
                  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon' },
                ].map((gm) => {
                  const isPicked = selectedGeminiModel === gm.id;
                  return (
                    <button
                      key={gm.id}
                      onClick={() => {
                        onSelectGeminiModel(gm.id);
                        if (activeCustom) {
                          onActivateAssistant(null);
                        }
                      }}
                      className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                        isPicked && !activeCustom
                          ? 'bg-[#D1FAE5] border-[#34D399] text-[#064E3B]'
                          : 'bg-white border-[#CBEAD7] text-[#375B49] hover:border-[#6EE7B7]'
                      }`}
                    >
                      <div className="text-[11px] font-semibold truncate">{gm.label}</div>
                      <div className="text-[10px] font-mono text-emerald-700 truncate">{gm.id}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {assistants.length === 0 ? (
              <p className="text-xs text-[#4A6F5C]">
                No custom assistants added yet. Use &ldquo;Create Your Assistant&rdquo; to connect external AI providers.
              </p>
            ) : (
              <div className="space-y-2.5">
                {assistants.map((a) => (
                  <div
                    key={a.id}
                    className={`rounded-xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
                      a.isActive
                        ? 'bg-[#E9F8EF] border-[#34D399]'
                        : 'bg-[#F7FCF9] border-[#CBEAD7]'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold text-[#0F2D20]">
                        {a.name}{' '}
                        <span className="text-[11px] font-normal text-emerald-700">
                          · {a.providerName}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#4A6F5C] font-mono">
                        {a.modelId} · {a.modelType} {a.keyHint ? `· Key ${a.keyHint}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {a.isActive ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" /> Active
                        </span>
                      ) : (
                        <button
                          onClick={() => onActivateAssistant(a.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold"
                        >
                          Set Active
                        </button>
                      )}
                      <button
                        onClick={() => onDeleteAssistant(a.id)}
                        className="p-1.5 rounded text-[#5A7F6C] hover:text-red-600"
                        title="Remove custom model"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. Gemini Models (Dynamically Loaded from Google API) */}
        {activeSection === 'gemini_models' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-[#0F2D20]">
                  Gemini Models (Live Google API Catalog)
                </h3>
                <p className="text-xs text-[#4A6F5C]">
                  Loaded dynamically from Google Gemini API via server endpoint — new releases appear automatically.
                </p>
              </div>
              <button
                onClick={onRefreshGeminiModels}
                disabled={loadingGeminiModels}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#BDE6CC] bg-[#F7FCF9] text-xs font-medium text-[#065F46] hover:border-[#34D399]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingGeminiModels ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {geminiModelsError && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 text-xs text-amber-900">
                {geminiModelsError}
              </div>
            )}

            <div className="max-h-96 overflow-y-auto space-y-2 pr-1">
              {dynamicGeminiModels.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-3 flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[#0F2D20]">{m.displayName}</div>
                    <div className="font-mono text-[11px] text-emerald-700">{m.id}</div>
                    {m.description && (
                      <p className="text-[11px] text-[#4A6F5C] line-clamp-2">{m.description}</p>
                    )}
                  </div>
                </div>
              ))}
              {!loadingGeminiModels && dynamicGeminiModels.length === 0 && !geminiModelsError && (
                <p className="text-xs text-[#4A6F5C] py-6 text-center">
                  Click Refresh to query live Gemini models from Google API.
                </p>
              )}
            </div>
          </div>
        )}

        {/* 5. API Providers */}
        {activeSection === 'api_providers' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">
              Supported AI Provider Templates
            </h3>
            <p className="text-xs text-[#4A6F5C]">
              Click any provider preset to pre-fill Create Your Assistant with its base URL.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { name: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o' },
                { name: 'Groq', url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
                { name: 'OpenRouter', url: 'https://openrouter.ai/api/v1', model: 'anthropic/claude-3.7-sonnet' },
                { name: 'Together AI', url: 'https://api.together.xyz/v1', model: 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo' },
              ].map((p) => (
                <button
                  key={p.name}
                  onClick={() => {
                    setProviderName(p.name);
                    setBaseUrl(p.url);
                    setModelId(p.model);
                    setActiveSection('create_assistant');
                  }}
                  className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] hover:border-[#34D399] hover:bg-[#E9F8EF] p-3.5 text-left transition-colors"
                >
                  <div className="text-xs font-semibold text-[#0F2D20]">{p.name}</div>
                  <div className="text-[11px] text-[#4A6F5C] font-mono truncate mt-0.5">
                    {p.url}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 6. Voice & Background Soundtrack Settings */}
        {activeSection === 'voice_settings' && (
          <div className="space-y-4">
            <VoiceStudio
              voiceGender={profile.voiceGender}
              language={profile.language}
              wakeWordEnabled={Boolean(profile.wakeWordEnabled)}
              onUpdatePrefs={(patch) => onUpdateProfile(patch)}
              voice={voice}
            />

            <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Music className="w-4 h-4 text-emerald-600" />
                  <div>
                    <div className="text-xs font-semibold text-[#0F2D20]">
                      Background Soundtrack (Real Audio Only)
                    </div>
                    <div className="text-[11px] text-[#4A6F5C]">
                      Reference: https://youtube.com/shorts/kbM0eMDlxbQ — upload your authorized .mp3 or .wav file (never replaced with synthetic sound).
                    </div>
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Select MP3 / WAV
                  <input
                    type="file"
                    accept="audio/mpeg,audio/wav,audio/mp3,audio/*"
                    className="hidden"
                    onChange={(e) => void handleUploadAudioFile(e.target.files?.[0])}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#D7EFE0]">
                <div className="text-xs">
                  {audioSnap.hasAsset ? (
                    <span className="text-emerald-700 font-medium">
                      Asset Ready: {audioSnap.assetName}
                    </span>
                  ) : (
                    <span className="text-amber-700">
                      Awaiting authorized MP3/WAV soundtrack file.
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {audioSnap.hasAsset && (
                    <>
                      <button
                        onClick={() =>
                          void backgroundAudioEngine
                            .setEnabled(!audioSnap.enabled)
                            .then(() =>
                              onUpdateProfile({
                                musicEnabled: backgroundAudioEngine.getSnapshot().enabled,
                              })
                            )
                        }
                        className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                          audioSnap.enabled
                            ? 'bg-[#86EFAC] border-[#6EE7B7] text-[#064E3B]'
                            : 'bg-white text-[#375B49] border-[#BDE6CC]'
                        }`}
                      >
                        Music {audioSnap.enabled ? 'ON' : 'OFF'}
                      </button>
                      <input
                        type="range"
                        min={0.05}
                        max={0.6}
                        step={0.02}
                        value={audioSnap.volume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          backgroundAudioEngine.setVolume(v);
                          void onUpdateProfile({ musicVolume: v });
                        }}
                        className="w-28 accent-emerald-600"
                        title="Background music volume"
                      />
                    </>
                  )}
                  {audioSnap.sourceKind === 'local-import' && (
                    <button
                      onClick={() =>
                        void backgroundAudioEngine
                          .removeImportedAudio()
                          .then(() => onUpdateProfile({ musicEnabled: false }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 border border-red-300 text-xs text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  )}
                </div>
              </div>
              {audioNotice && <div className="text-[11px] text-emerald-700">{audioNotice}</div>}
            </div>
          </div>
        )}

        {/* 7. Connect WhatsApp — Simple Setup (No OTP / Trusted Numbers + Command Monitoring) */}
        {activeSection === 'connect_whatsapp' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-semibold text-[#0F2D20]">
                  Connect WhatsApp
                </h3>
                <p className="text-xs text-emerald-700 mt-0.5">
                  Trusted Number Gate &amp; Cloud API Webhook Status
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                    monitoringEnabled && trustedNumbers.length > 0
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                      : 'bg-white border-[#CBEAD7] text-[#375B49]'
                  }`}
                >
                  Trusted Gate: {monitoringEnabled ? 'Active' : 'Paused'}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                    waCloudStatus.cloudApiConfigured
                      ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                      : 'bg-amber-50 border-amber-300 text-amber-800'
                  }`}
                >
                  Live Cloud API: {waCloudStatus.cloudApiConfigured ? 'Configured' : 'Not Configured'}
                </span>
              </div>
            </div>

            {!waCloudStatus.cloudApiConfigured && waCloudStatus.checked && (
              <div className="rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 text-[11px] text-amber-900">
                <strong>Live WhatsApp Delivery Offline:</strong> {waCloudStatus.reason} Webhook endpoint{' '}
                <code className="font-mono text-amber-950 underline">/api/whatsapp/webhook</code> is ready on the server once Meta credentials are provided. You can test the local Trusted Sender Gate immediately below.
              </div>
            )}

            {waError && (
              <div className="rounded-lg bg-red-50 border border-red-300 px-3 py-2 text-xs text-red-700">
                {waError}
              </div>
            )}
            {waInfo && (
              <div className="rounded-lg bg-emerald-50 border border-emerald-300 px-3 py-2 text-xs text-emerald-800">
                {waInfo}
              </div>
            )}

            {/* Step 1: Enter Number & Save Number */}
            <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 space-y-2.5">
              <label className="block text-xs font-semibold text-[#0F2D20]">
                Enter Your WhatsApp Number
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="tel"
                  placeholder="+923001234567"
                  value={waNumberInput}
                  onChange={(e) => setWaNumberInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSaveTrustedNumber();
                    }
                  }}
                  className="flex-1 rounded-lg bg-white border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                />
                <button
                  onClick={handleSaveTrustedNumber}
                  disabled={waBusy || !waNumberInput.trim()}
                  className="px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                >
                  Save Number
                </button>
              </div>
            </div>

            {/* Step 2: Trusted Numbers List (Editable & Removable) */}
            <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-[#0F2D20]">
                  Trusted Numbers ({trustedNumbers.length})
                </div>
                <span className="text-[11px] text-[#4A6F5C]">
                  Only saved trusted numbers can send commands
                </span>
              </div>

              {trustedNumbers.length === 0 ? (
                <p className="text-xs text-[#4A6F5C] py-2">
                  No trusted WhatsApp numbers saved yet. Enter a number above and press Save Number.
                </p>
              ) : (
                <div className="space-y-2">
                  {trustedNumbers.map((num, idx) => (
                    <div
                      key={`${num}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#CBEAD7] px-3 py-2"
                    >
                      {editingIndex === idx ? (
                        <div className="flex flex-1 items-center gap-2">
                          <input
                            type="tel"
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            className="flex-1 rounded bg-[#F7FCF9] border border-[#34D399] px-2.5 py-1 text-xs text-[#0F2D20] font-mono focus:outline-none"
                          />
                          <button
                            onClick={() => handleSaveEditedNumber(idx)}
                            disabled={waBusy}
                            className="p-1.5 rounded bg-[#86EFAC] border border-[#6EE7B7] text-[#064E3B] hover:bg-[#4ADE80]"
                            title="Save edit"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingIndex(null);
                              setEditingValue('');
                            }}
                            className="p-1.5 rounded bg-[#E9F8EF] text-[#375B49] hover:text-[#0F2D20]"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="font-mono text-xs text-[#0F2D20]">{num}</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                setEditingIndex(idx);
                                setEditingValue(num);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F7FCF9] border border-[#BDE6CC] text-[11px] text-[#065F46] hover:border-[#34D399]"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                            <button
                              onClick={() => handleRemoveTrustedNumber(idx)}
                              disabled={waBusy}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-50 border border-red-300 text-[11px] text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="w-3 h-3" /> Remove
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 3: Command Monitoring ON / OFF */}
            <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#0F2D20]">Command Monitoring</div>
                <div className="text-[11px] text-[#4A6F5C]">
                  When ON, incoming messages from saved Trusted Numbers execute SENTEX commands.
                </div>
              </div>
              <button
                onClick={handleToggleCommandMonitoring}
                disabled={waBusy}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors border ${
                  monitoringEnabled
                    ? 'bg-[#86EFAC] hover:bg-[#4ADE80] border-[#6EE7B7] text-[#064E3B]'
                    : 'bg-white hover:bg-[#E9F8EF] text-[#375B49] border-[#BDE6CC]'
                }`}
              >
                {monitoringEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="rounded-xl bg-[#E9F8EF] border border-[#CBEAD7] px-3.5 py-2.5 text-[11px] text-[#375B49]">
              Saving a number adds it to SENTEX&apos;s Trusted Numbers without OTP. Live delivery of external WhatsApp messages separately requires an active WhatsApp session or Cloud API integration.
            </div>

            {/* Trusted Sender Command Tester */}
            <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 space-y-2.5">
              <div className="text-xs font-semibold text-[#0F2D20]">
                Send WhatsApp Command (Trusted Sender Gate)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="tel"
                  placeholder="Sender number (+92300...)"
                  value={waTestSender}
                  onChange={(e) => setWaTestSender(e.target.value)}
                  className="rounded-lg bg-white border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] font-mono focus:outline-none focus:border-[#34D399]"
                />
                <input
                  placeholder="Enter command for SENTEX..."
                  value={waCommandInput}
                  onChange={(e) => setWaCommandInput(e.target.value)}
                  className="sm:col-span-2 rounded-lg bg-white border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                />
              </div>
              <button
                onClick={handleTestIncomingCommand}
                disabled={waBusy || !waCommandInput.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> Execute WhatsApp Command
              </button>
            </div>
          </div>
        )}

        {/* 8, 9, 10, 13: Permissions & Security */}
        {(activeSection === 'computer_permissions' ||
          activeSection === 'browser_permissions' ||
          activeSection === 'gallery_permissions' ||
          activeSection === 'security_privacy') && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">
              PC, Browser, Gallery &amp; Security Permissions
            </h3>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#375B49]">PC Access Level</label>
              <select
                value={settings.pcControlLevel}
                onChange={(e) =>
                  onUpdateSettings({
                    pcControlLevel: e.target.value as WorkspaceSettings['pcControlLevel'],
                  })
                }
                className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] focus:outline-none focus:border-[#34D399]"
              >
                <option value="routine_auto_sensitive_approval">
                  Automatic routine tasks, sensitive actions require approval (Recommended)
                </option>
                <option value="per_feature">Individual permission per feature</option>
                <option value="full_with_confirmation">
                  Full access with sensitive-action confirmation
                </option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { key: 'allowMouseKeyboard', label: 'Mouse & Keyboard Control' },
                { key: 'allowFileManager', label: 'File Manager (Create/Edit/Organize)' },
                { key: 'allowBrowserControl', label: 'Browser Control & Web Automation' },
                { key: 'allowGalleryAccess', label: 'Gallery & Photos/Videos Access' },
                { key: 'allowTerminalExec', label: 'Terminal & Command Execution' },
                { key: 'requireDeleteApproval', label: 'Require Confirmation Before Delete' },
              ].map((perm) => {
                const k = perm.key as keyof WorkspaceSettings;
                const val = Boolean(settings[k]);
                return (
                  <label
                    key={perm.key}
                    className="flex items-center justify-between p-3 rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] cursor-pointer hover:border-[#6EE7B7]"
                  >
                    <span className="text-xs text-[#0F2D20]">{perm.label}</span>
                    <input
                      type="checkbox"
                      checked={val}
                      onChange={(e) => onUpdateSettings({ [k]: e.target.checked })}
                      className="accent-emerald-600"
                    />
                  </label>
                );
              })}
            </div>

            {activeSection === 'security_privacy' && (
              <div className="rounded-xl bg-[#F7FCF9] border border-[#CBEAD7] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-emerald-600" />
                    <div>
                      <div className="text-xs font-semibold text-[#0F2D20]">
                        Workspace App Lock (Scrypt PIN / Passphrase)
                      </div>
                      <div className="text-[11px] text-[#4A6F5C]">
                        Require a PIN or passphrase before accessing SENTEX desktop or browser controls.
                      </div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                      settings.appLockEnabled
                        ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                        : 'bg-white border-[#CBEAD7] text-[#375B49]'
                    }`}
                  >
                    {settings.appLockEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={lockPinInput}
                    onChange={(e) => setLockPinInput(e.target.value)}
                    placeholder={
                      settings.appLockEnabled
                        ? 'Enter new PIN/passphrase to update...'
                        : 'Set 4–64 char PIN or passphrase...'
                    }
                    className="flex-1 rounded-lg bg-white border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none focus:border-[#34D399]"
                  />
                  <button
                    disabled={lockBusy || !lockPinInput.trim()}
                    onClick={() => void handleEnableAppLock()}
                    className="px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                  >
                    {settings.appLockEnabled ? 'Update Lock PIN' : 'Enable App Lock'}
                  </button>
                  {settings.appLockEnabled && (
                    <>
                      {onLockNow && (
                        <button
                          onClick={onLockNow}
                          className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-xs font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap"
                        >
                          Lock Now
                        </button>
                      )}
                      <button
                        disabled={lockBusy}
                        onClick={() => void handleDisableAppLock()}
                        className="px-3 py-2 rounded-lg bg-red-50 border border-red-300 text-xs font-semibold text-red-700 hover:bg-red-100 whitespace-nowrap"
                      >
                        Disable
                      </button>
                    </>
                  )}
                </div>
                {lockStatusMsg && <div className="text-[11px] text-emerald-700">{lockStatusMsg}</div>}
              </div>
            )}
          </div>
        )}

        {/* 11, 12, 14, 15, 16: Remaining structured panels */}
        {activeSection === 'memory_management' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">Memory Management</h3>
            <p className="text-xs text-[#375B49]">
              SENTEX automatically injects pinned and recent memories into Gemini prompts and detects phrases like &ldquo;Remember this&rdquo; or &ldquo;yaad rakhna&rdquo;.
            </p>
            <button
              onClick={onExportBackup}
              className="px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold"
            >
              Export All Memories &amp; Workspace Data
            </button>
          </div>
        )}

        {activeSection === 'automation_settings' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">Automation Settings</h3>
            <p className="text-xs text-[#375B49]">
              Scheduled routines and startup tasks respect Emergency Stop and sensitive action confirmation rules.
            </p>
          </div>
        )}

        {activeSection === 'keyboard_shortcuts' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">Keyboard Shortcuts</h3>
            <div className="divide-y divide-[#D7EFE0] text-xs">
              {[
                ['Ctrl + K', 'Open SENTEX Command Palette'],
                ['Ctrl + Enter', 'Send Prompt in Chat'],
                ['Shift + Enter', 'Insert New Line in Chat'],
                ['Alt + V', 'Open Voice Conversation Studio'],
              ].map(([key, desc]) => (
                <div key={key} className="py-2.5 flex justify-between">
                  <span className="text-[#375B49]">{desc}</span>
                  <kbd className="font-mono px-2 py-0.5 rounded bg-[#E9F8EF] border border-[#BDE6CC] text-[#065F46]">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeSection === 'backup_restore' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">Backup &amp; Restore</h3>
            <p className="text-xs text-[#375B49]">
              Download a full JSON snapshot of your SENTEX memories, custom assistants, tasks, automations, and notes.
            </p>
            <button
              onClick={onExportBackup}
              className="px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] border border-[#6EE7B7] text-[#064E3B] text-xs font-semibold"
            >
              Download Complete Backup (.json)
            </button>
          </div>
        )}

        {activeSection === 'appearance_themes' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0F2D20]">Appearance &amp; Themes</h3>
            <p className="text-xs text-[#375B49]">
              Official SENTEX v2.0 Light Mint &amp; Botanical Sage neural workspace theme active.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
