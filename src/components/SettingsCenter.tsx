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
  initialSection = 'general',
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
  const [audioSnap, setAudioSnap] = useState<BackgroundAudioSnapshot>(backgroundAudioEngine.getSnapshot());

  // Assistant form state
  const [asstName, setAsstName] = useState('');
  const [providerName, setProviderName] = useState('');
  const [modelId, setModelId] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [modelType, setModelType] = useState<CustomAssistant['modelType']>('chat');
  const [apiKey, setApiKey] = useState('');
  const [savingAsst, setSavingAsst] = useState(false);

  // WhatsApp testing state
  const [waNumber, setWaNumber] = useState('');
  const [waText, setWaText] = useState('SENTEX status check');
  const [waSending, setWaSending] = useState(false);

  // App lock state
  const [lockPinInput, setLockPinInput] = useState('');
  const [lockStatusMsg, setLockStatusMsg] = useState<string | null>(null);
  const [lockBusy, setLockBusy] = useState(false);

  // Ref image state
  const [refImgError, setRefImgError] = useState<string | null>(null);

  // Desktop auto-start
  const [desktopAutoStart, setDesktopAutoStartState] = useState(profile.autoStartPcRuntime || false);
  const inDesktop = isDesktopAppEnvironment();

  useEffect(() => {
    const unsub = backgroundAudioEngine.subscribe(setAudioSnap);
    if (inDesktop) {
      void getDesktopAutoStart().then(setDesktopAutoStartState);
    }
    return () => unsub();
  }, [inDesktop]);

  const handleSaveAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asstName.trim() || !modelId.trim()) return;
    setSavingAsst(true);
    try {
      await onCreateAssistant({
        name: asstName.trim(),
        providerName: providerName.trim() || 'Custom',
        modelId: modelId.trim(),
        baseUrl: baseUrl.trim() || 'https://api.openai.com/v1',
        modelType,
        apiKey: apiKey.trim(),
      });
      setAsstName('');
      setProviderName('');
      setModelId('');
      setApiKey('');
      onLogEvent('Assistant Created', asstName.trim());
    } finally {
      setSavingAsst(false);
    }
  };

  const handleUploadReferenceImage = async (file?: File) => {
    if (!file) return;
    setRefImgError(null);
    if (!file.type.startsWith('image/')) {
      setRefImgError('Please choose an image file.');
      return;
    }
    try {
      const dataUrl = await compressReferenceImageToDataUrl(file);
      await onUpdateProfile({
        referenceImageDataUrl: dataUrl,
        referenceImageName: file.name,
      });
      onLogEvent('Personal Reference Image Updated', file.name);
    } catch {
      setRefImgError('Could not process image file.');
    }
  };

  const handleEnableAppLock = async () => {
    if (!lockPinInput.trim()) return;
    setLockBusy(true);
    setLockStatusMsg(null);
    try {
      await onUpdateSettings({
        appLockEnabled: true,
        appLockHash: lockPinInput.trim(),
      });
      setLockStatusMsg('App Lock PIN configured successfully.');
      setLockPinInput('');
      onLockConfigured?.();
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
    } finally {
      setLockBusy(false);
    }
  };

  const activeCustom = assistants.find((a) => a.isActive);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left Navigation Sidebar */}
      <div className="xl:col-span-4 sentex-panel rounded-2xl p-3 space-y-1 max-h-[720px] overflow-y-auto">
        <div className="px-3 py-2 font-display text-xs font-semibold text-[#F1F7FF] uppercase tracking-wider">
          Settings &amp; Modules
        </div>
        {SECTION_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveSection(item.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors text-left ${
                active
                  ? 'bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-[#F1F7FF] font-semibold shadow-md shadow-[#006BFF]/20'
                  : 'text-[#91B8DC] hover:bg-[#081B32] hover:text-[#F1F7FF] border border-transparent'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#F1F7FF]' : 'text-[#00C8FF]'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right Active Settings Panel */}
      <div className="xl:col-span-8 sentex-panel rounded-2xl p-5 space-y-5 bg-[#071D38] border border-[#07518A]">
        {/* 1. General Settings */}
        {activeSection === 'general' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-[#F1F7FF]">General Settings</h3>
              {onReopenOnboarding && (
                <button
                  onClick={onReopenOnboarding}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#07518A] bg-[#071D38] hover:border-[#00C8FF] text-xs font-medium text-[#F1F7FF]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#00C8FF]" />
                  Run Onboarding Setup
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#91B8DC]">Operator Display Name</label>
                <input
                  value={profile.displayName}
                  onChange={(e) => void onUpdateProfile({ displayName: e.target.value })}
                  className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#91B8DC]">Workspace Name</label>
                <input
                  value={profile.workspaceName || 'LOCAL WORKSPACE'}
                  onChange={(e) => void onUpdateProfile({ workspaceName: e.target.value })}
                  className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#91B8DC]">Primary Work Focus</label>
                <input
                  value={profile.workSummary || ''}
                  placeholder="e.g. Trading, coding, business automation"
                  onChange={(e) => void onUpdateProfile({ workSummary: e.target.value })}
                  className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#91B8DC]">Tracked Interests</label>
                <input
                  value={profile.interests || ''}
                  placeholder="e.g. Gold XAU/USD, Lahore weather, AI tech"
                  onChange={(e) => void onUpdateProfile({ interests: e.target.value })}
                  className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                />
              </div>
            </div>

            {/* Optional Personal Reference Image */}
            <div className="rounded-xl bg-[#081B32] border border-[#07518A] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-[#F1F7FF]">
                    Personal Reference Image (Optional)
                  </div>
                  <div className="text-[11px] text-[#91B8DC]">
                    Upload, preview, replace, or delete an optional reference image for your workspace.
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] border border-[#00C8FF] text-[#F1F7FF] text-xs font-semibold cursor-pointer shadow-sm">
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
              {refImgError && <div className="text-xs text-red-400">{refImgError}</div>}
              {profile.referenceImageDataUrl && (
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={profile.referenceImageDataUrl}
                    alt="Personal Reference Image"
                    className="w-16 h-16 rounded-xl object-cover border border-[#00C8FF]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs text-[#F1F7FF] truncate">
                      {profile.referenceImageName || 'Personal Reference Image'}
                    </div>
                    <button
                      onClick={() =>
                        void onUpdateProfile({
                          referenceImageDataUrl: '',
                          referenceImageName: '',
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-950/40 border border-red-800 text-[11px] text-red-300 hover:bg-red-900/40"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              )}
            </div>

            {inDesktop && (
              <label className="flex items-center justify-between rounded-xl bg-[#081B32] border border-[#07518A] p-3.5 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#F1F7FF]">
                    Launch SENTEX Desktop Runtime on Windows Startup
                  </div>
                  <div className="text-[11px] text-[#91B8DC]">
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
                  className="accent-[#00C8FF]"
                />
              </label>
            )}

            <p className="text-xs text-[#91B8DC]">
              Active Assistant Engine:{' '}
              <span className="text-[#00C8FF] font-semibold">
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
              <h3 className="font-display text-base font-semibold text-[#F1F7FF]">
                Create Your Assistant — Custom AI Models
              </h3>
              <p className="text-xs text-[#91B8DC] mt-0.5">
                Built-in Gemini is active by default. Adding a custom assistant activates it automatically; removing all custom assistants restores default Gemini.
              </p>
            </div>

            <form onSubmit={handleSaveAssistant} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#91B8DC]">Assistant Name</label>
                  <input
                    required
                    placeholder="e.g. SENTEX Coder Pro"
                    value={asstName}
                    onChange={(e) => setAsstName(e.target.value)}
                    className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#91B8DC]">Provider Name</label>
                  <input
                    required
                    placeholder="e.g. OpenAI, Groq, OpenRouter, Ollama"
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#91B8DC]">Model ID</label>
                  <input
                    required
                    placeholder="e.g. gpt-4o, llama-3.3-70b-versatile"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#91B8DC]">Model Type</label>
                  <select
                    value={modelType}
                    onChange={(e) => setModelType(e.target.value as CustomAssistant['modelType'])}
                    className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
                  >
                    <option value="chat" className="bg-[#071D38]">Chat &amp; Assistant</option>
                    <option value="coding" className="bg-[#071D38]">Coding Engine</option>
                    <option value="vision" className="bg-[#071D38]">Vision &amp; Analysis</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#91B8DC]">Provider Base URL</label>
                <input
                  required
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-[#91B8DC]">API Key (Encrypted Locally)</label>
                <input
                  type="password"
                  placeholder="sk-..."
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                />
              </div>

              <button
                type="submit"
                disabled={savingAsst || !asstName.trim() || !modelId.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-xs font-semibold text-[#F1F7FF] shadow-md shadow-[#006BFF]/20 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" /> {savingAsst ? 'Saving...' : 'Save & Activate Assistant'}
              </button>
            </form>

            <div className="space-y-2 pt-3 border-t border-[#07518A]">
              <h4 className="text-xs font-semibold text-[#F1F7FF]">Configured Custom Assistants</h4>
              {assistants.length === 0 ? (
                <div className="text-xs text-[#91B8DC]">No custom assistants created yet. Built-in Gemini is active.</div>
              ) : (
                <div className="space-y-2">
                  {assistants.map((ast) => (
                    <div
                      key={ast.id}
                      className={`flex items-center justify-between p-3 rounded-xl border ${
                        ast.isActive
                          ? 'bg-[#081B32] border-[#00C8FF]'
                          : 'bg-[#071D38] border-[#07518A]'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#F1F7FF] flex items-center gap-2">
                          <span>{ast.name}</span>
                          {ast.isActive && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] bg-[#00C8FF]/20 text-[#00C8FF] border border-[#00C8FF]/40 uppercase font-bold">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#91B8DC]">
                          {ast.providerName} · {ast.modelId} ({ast.modelType})
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {!ast.isActive && (
                          <button
                            onClick={() => void onActivateAssistant(ast.id)}
                            className="px-2.5 py-1 rounded bg-[#071D38] border border-[#07518A] text-xs text-[#00C8FF] hover:border-[#00C8FF]"
                          >
                            Activate
                          </button>
                        )}
                        <button
                          onClick={() => void onDeleteAssistant(ast.id)}
                          className="p-1.5 rounded text-[#91B8DC] hover:text-red-400 hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. AI Model Manager */}
        {activeSection === 'model_manager' && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">AI Model Manager</h3>
            <p className="text-xs text-[#91B8DC]">
              Select which Gemini model powers SENTEX intelligence workspace reasoning, code generation, and chat.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite', desc: 'Lightning fast responses & casual queries' },
                { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', desc: 'Advanced reasoning, multimodal & deep coding' },
                { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', desc: 'Heavy analysis & long-horizon synthesis' },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => onSelectGeminiModel(m.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    selectedGeminiModel === m.id
                      ? 'bg-gradient-to-r from-[#007BFF] to-[#00C8FF] border-[#00C8FF] text-[#F1F7FF] shadow-md shadow-[#006BFF]/20'
                      : 'bg-[#071D38] border-[#07518A] text-[#91B8DC] hover:text-[#F1F7FF]'
                  }`}
                >
                  <div className="text-xs font-semibold">{m.name}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4. Gemini Models (Live API) */}
        {activeSection === 'gemini_models' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Gemini Live Models</h3>
                <p className="text-xs text-[#91B8DC]">Fetched live from Google AI Studio / Gemini API registry</p>
              </div>
              <button
                onClick={onRefreshGeminiModels}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#071D38] border border-[#07518A] hover:border-[#00C8FF] text-xs text-[#F1F7FF]"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingGeminiModels ? 'animate-spin' : ''}`} /> Refresh
              </button>
            </div>

            {geminiModelsError && (
              <div className="text-xs text-amber-300 bg-amber-950/40 p-3 rounded-lg border border-amber-800">
                {geminiModelsError}
              </div>
            )}

            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {dynamicGeminiModels.map((gm) => (
                <div
                  key={gm.id}
                  className="p-3 rounded-xl bg-[#071D38] border border-[#07518A] flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-semibold text-[#F1F7FF]">{gm.displayName || gm.id}</div>
                    <div className="text-[10px] text-[#91B8DC]">{gm.id} · {gm.description}</div>
                  </div>
                  <span className="text-[10px] text-[#00D68F] font-medium bg-[#081B32] px-2 py-0.5 rounded border border-[#07518A]">
                    Available
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. API Providers */}
        {activeSection === 'api_providers' && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">API Providers &amp; Grounding</h3>
            <p className="text-xs text-[#91B8DC]">
              SENTEX integrates Binance public market data, Twelve Data, and Google Gemini API out of the box.
            </p>
          </div>
        )}

        {/* 6. Voice Settings */}
        {activeSection === 'voice_settings' && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Voice Settings &amp; Studio</h3>
            <VoiceStudio
              voiceGender={profile.voiceGender}
              language={profile.language}
              wakeWordEnabled={Boolean(profile.wakeWordEnabled)}
              onUpdatePrefs={(patch) => void onUpdateProfile(patch)}
              voice={voice}
            />
          </div>
        )}

        {/* 7. Connect WhatsApp */}
        {activeSection === 'connect_whatsapp' && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">WhatsApp Monitoring &amp; Alerts</h3>
            <p className="text-xs text-[#91B8DC]">
              Configure trusted phone numbers for incoming WhatsApp notifications and automated dispatch triggers.
            </p>
            <div className="space-y-2">
              <label className="text-xs font-medium text-[#91B8DC]">Trusted WhatsApp Number</label>
              <input
                placeholder="+923001234567"
                value={waNumber}
                onChange={(e) => setWaNumber(e.target.value)}
                className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF]"
              />
              <button
                onClick={async () => {
                  if (!waNumber.trim()) return;
                  setWaSending(true);
                  try {
                    await onSendWhatsAppCommand(waNumber.trim(), waText);
                    onLogEvent('WhatsApp Alert Sent', waNumber.trim());
                  } finally {
                    setWaSending(false);
                  }
                }}
                disabled={waSending || !waNumber.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-xs font-semibold text-[#F1F7FF] shadow-sm disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> {waSending ? 'Sending...' : 'Send Test WhatsApp Message'}
              </button>
            </div>
          </div>
        )}

        {/* 8, 9, 10. Computer, Browser & Gallery Permissions */}
        {(activeSection === 'computer_permissions' ||
          activeSection === 'browser_permissions' ||
          activeSection === 'gallery_permissions') && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">
              PC, Browser, Gallery &amp; Security Permissions
            </h3>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[#91B8DC]">PC Access Level</label>
              <select
                value={settings.pcControlLevel}
                onChange={(e) =>
                  onUpdateSettings({
                    pcControlLevel: e.target.value as WorkspaceSettings['pcControlLevel'],
                  })
                }
                className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
              >
                <option value="routine_auto_sensitive_approval" className="bg-[#071D38]">
                  Automatic routine tasks, sensitive actions require approval (Recommended)
                </option>
                <option value="per_feature" className="bg-[#071D38]">Individual permission per feature</option>
                <option value="full_with_confirmation" className="bg-[#071D38]">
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
                    className="flex items-center justify-between p-3 rounded-xl bg-[#071D38] border border-[#07518A] cursor-pointer hover:border-[#00C8FF]"
                  >
                    <span className="text-xs text-[#F1F7FF]">{perm.label}</span>
                    <input
                      type="checkbox"
                      checked={val}
                      onChange={(e) => onUpdateSettings({ [k]: e.target.checked })}
                      className="accent-[#00C8FF]"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* 13. Security & Privacy */}
        {activeSection === 'security_privacy' && (
          <div className="space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Security &amp; Privacy</h3>
            <div className="rounded-xl bg-[#071D38] border border-[#07518A] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#00C8FF]" />
                  <div>
                    <div className="text-xs font-semibold text-[#F1F7FF]">
                      Workspace App Lock (PIN / Passphrase)
                    </div>
                    <div className="text-[11px] text-[#91B8DC]">
                      Require a PIN or passphrase before accessing SENTEX desktop or browser controls.
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    settings.appLockEnabled
                      ? 'bg-[#071D38] border-[#00D68F] text-[#00D68F]'
                      : 'bg-[#071D38] border-[#07518A] text-[#91B8DC]'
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
                  className="flex-1 rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
                />
                <button
                  disabled={lockBusy || !lockPinInput.trim()}
                  onClick={() => void handleEnableAppLock()}
                  className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-[#F1F7FF] text-xs font-semibold disabled:opacity-50 whitespace-nowrap shadow-sm"
                >
                  {settings.appLockEnabled ? 'Update Lock PIN' : 'Enable App Lock'}
                </button>
                {settings.appLockEnabled && (
                  <>
                    {onLockNow && (
                      <button
                        onClick={onLockNow}
                        className="px-3 py-2 rounded-lg bg-amber-950/40 border border-amber-800 text-xs font-semibold text-amber-300 hover:bg-amber-900/40 whitespace-nowrap"
                      >
                        Lock Now
                      </button>
                    )}
                    <button
                      disabled={lockBusy}
                      onClick={() => void handleDisableAppLock()}
                      className="px-3 py-2 rounded-lg bg-red-950/40 border border-red-800 text-xs font-semibold text-red-300 hover:bg-red-900/40 whitespace-nowrap"
                    >
                      Disable
                    </button>
                  </>
                )}
              </div>
              {lockStatusMsg && <div className="text-[11px] text-[#00C8FF]">{lockStatusMsg}</div>}
            </div>
          </div>
        )}

        {/* 11. Memory Management */}
        {activeSection === 'memory_management' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Memory Management</h3>
            <p className="text-xs text-[#91B8DC]">
              SENTEX automatically injects pinned and recent memories into Gemini prompts and detects phrases like &ldquo;Remember this&rdquo;.
            </p>
            <button
              onClick={onExportBackup}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-[#F1F7FF] text-xs font-semibold shadow-sm"
            >
              Export All Memories &amp; Workspace Data
            </button>
          </div>
        )}

        {/* 12. Automation Settings */}
        {activeSection === 'automation_settings' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Automation Settings</h3>
            <p className="text-xs text-[#91B8DC]">
              Scheduled routines and startup tasks respect Emergency Stop and sensitive action confirmation rules.
            </p>
          </div>
        )}

        {/* 14. Keyboard Shortcuts */}
        {activeSection === 'keyboard_shortcuts' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Keyboard Shortcuts</h3>
            <div className="divide-y divide-[#07518A] text-xs">
              {[
                ['Ctrl + K', 'Open SENTEX Command Palette'],
                ['Ctrl + Enter', 'Send Prompt in Chat'],
                ['Shift + Enter', 'Insert New Line in Chat'],
                ['Alt + V', 'Open Voice Conversation Studio'],
              ].map(([key, desc]) => (
                <div key={key} className="py-2.5 flex justify-between">
                  <span className="text-[#91B8DC]">{desc}</span>
                  <kbd className="font-mono px-2 py-0.5 rounded bg-[#081B32] border border-[#07518A] text-[#00C8FF]">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 15. Backup & Restore */}
        {activeSection === 'backup_restore' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Backup &amp; Restore</h3>
            <p className="text-xs text-[#91B8DC]">
              Download a full JSON snapshot of your SENTEX memories, custom assistants, tasks, automations, and notes.
            </p>
            <button
              onClick={onExportBackup}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-[#F1F7FF] text-xs font-semibold shadow-sm"
            >
              Download Complete Backup (.json)
            </button>
          </div>
        )}

        {/* 16. Appearance & Themes */}
        {activeSection === 'appearance_themes' && (
          <div className="space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F1F7FF]">Appearance &amp; Themes</h3>
            <p className="text-xs text-[#91B8DC]">
              Official SENTEX v2.0 Electric Blue &amp; Neon Cyan neural workspace theme active.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
