import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Music,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/sentex';
import { backgroundAudioEngine, type BackgroundAudioSnapshot } from '../lib/audioEngine';
import {
  getDesktopAutoStart,
  isDesktopAppEnvironment,
  setDesktopAutoStart,
} from '../lib/commandExecutor';

interface OnboardingModalProps {
  profile: UserProfile;
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onClose: () => void;
}

export async function compressReferenceImageToDataUrl(file: File): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('Invalid image file'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export function OnboardingModal({ profile, onUpdateProfile, onClose }: OnboardingModalProps) {
  const [step, setStep] = useState(1);
  const [preferredName, setPreferredName] = useState(profile.preferredName || profile.displayName || 'Operator');
  const [workSummary, setWorkSummary] = useState(profile.workSummary || '');
  const [interests, setInterests] = useState(profile.interests || '');
  const [language, setLanguage] = useState<UserProfile['language']>(profile.language || 'roman-ur');
  const [voiceGender, setVoiceGender] = useState<UserProfile['voiceGender']>(profile.voiceGender || 'male');
  const [refImageUrl, setRefImageUrl] = useState(profile.referenceImageDataUrl || '');
  const [refImageName, setRefImageName] = useState(profile.referenceImageName || '');
  const [imgError, setImgError] = useState<string | null>(null);
  const [audioSnap, setAudioSnap] = useState<BackgroundAudioSnapshot>(backgroundAudioEngine.getSnapshot());
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [autoStart, setAutoStart] = useState(false);
  const [saving, setSaving] = useState(false);

  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const inDesktop = isDesktopAppEnvironment();

  useEffect(() => {
    const unsub = backgroundAudioEngine.subscribe(setAudioSnap);
    if (inDesktop) {
      void getDesktopAutoStart().then(setAutoStart);
    }
    return () => unsub();
  }, [inDesktop]);

  const handleReferenceUpload = async (file?: File) => {
    if (!file) return;
    setImgError(null);
    if (!file.type.startsWith('image/')) {
      setImgError('Please select an image file (PNG, JPG, WebP).');
      return;
    }
    try {
      const compactUrl = await compressReferenceImageToDataUrl(file);
      setRefImageUrl(compactUrl);
      setRefImageName(file.name);
    } catch {
      setImgError('Could not process that image file.');
    }
  };

  const handleAudioUpload = async (file?: File) => {
    if (!file) return;
    setAudioNotice(null);
    const res = await backgroundAudioEngine.importUserAudioFile(file);
    if (!res.ok) {
      setAudioNotice(res.error || 'Could not load audio file.');
    } else {
      setAudioNotice(`Loaded "${file.name}" for seamless background playback.`);
    }
  };

  const finishOnboarding = async () => {
    setSaving(true);
    try {
      if (inDesktop) {
        await setDesktopAutoStart(autoStart);
      }
      await onUpdateProfile({
        displayName: preferredName.trim() || profile.displayName || 'Operator',
        preferredName: preferredName.trim() || 'Operator',
        workSummary: workSummary.trim(),
        interests: interests.trim(),
        language,
        voiceGender,
        voiceName: voiceGender === 'female' ? 'Kore' : 'Charon',
        referenceImageDataUrl: refImageUrl || undefined,
        referenceImageName: refImageName || undefined,
        musicEnabled: audioSnap.enabled,
        musicVolume: audioSnap.volume,
        autoStartPcRuntime: autoStart,
        onboardingCompleted: true,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F2D20]/35 backdrop-blur-md flex items-center justify-center p-4">
      <div className="sentex-panel-active rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#BDE6CC] pb-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F2D20]">
                SENTEX AI — One-Time Setup
              </h2>
              <p className="text-[11px] text-[#4A6F5C]">Step {step} of 5</p>
            </div>
          </div>
          <button
            onClick={() => void finishOnboarding()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-[#4A6F5C] hover:text-[#0F2D20]"
          >
            Skip <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Step 1: Identity & Context */}
        {step === 1 && (
          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
              Operator Profile &amp; Context
            </h3>
            <div className="space-y-1">
              <label className="text-xs text-[#375B49]">How should SENTEX address you?</label>
              <input
                value={preferredName}
                onChange={(e) => setPreferredName(e.target.value)}
                placeholder="Your name..."
                className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#375B49]">What do you mainly work on? (Optional)</label>
              <input
                value={workSummary}
                onChange={(e) => setWorkSummary(e.target.value)}
                placeholder="e.g. Trading analysis, software engineering, business operations"
                className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#375B49]">Key topics you track (Optional)</label>
              <input
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                placeholder="e.g. Gold XAU/USD, Lahore weather, AI tech news"
                className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-2 text-xs text-[#0F2D20]"
              />
            </div>
          </div>
        )}

        {/* Step 2: Language & Voice Persona */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-emerald-600" />
              <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
                Language &amp; Voice Persona
              </h3>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'roman-ur' as const, label: 'Roman Urdu + Urdu Voice' },
                { id: 'en' as const, label: 'English' },
                { id: 'ur' as const, label: 'Urdu (اردو)' },
              ].map((l) => (
                <button
                  key={l.id}
                  onClick={() => setLanguage(l.id)}
                  className={`p-3 rounded-xl border text-xs font-medium transition-colors ${
                    language === l.id
                      ? 'bg-[#D1FAE5] border-[#34D399] text-[#064E3B] font-semibold'
                      : 'bg-[#F7FCF9] border-[#BDE6CC] text-[#375B49]'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'male' as const, title: 'Male Agent (Charon)', sub: 'Calm, confident tone' },
                { id: 'female' as const, title: 'Female Agent (Kore)', sub: 'Warm, articulate tone' },
              ].map((v) => (
                <button
                  key={v.id}
                  onClick={() => setVoiceGender(v.id)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    voiceGender === v.id
                      ? 'bg-[#D1FAE5] border-[#34D399] text-[#064E3B]'
                      : 'bg-[#F7FCF9] border-[#BDE6CC] text-[#375B49]'
                  }`}
                >
                  <div className="text-xs font-semibold">{v.title}</div>
                  <div className="text-[11px] text-[#5A7F6C]">{v.sub}</div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
                window.speechSynthesis.cancel();
                const sample =
                  language === 'en'
                    ? `Hello! SENTEX ${voiceGender} voice agent is active.`
                    : `Assalam-o-Alaikum! Main SENTEX ka ${voiceGender} voice agent hoon.`;
                const u = new SpeechSynthesisUtterance(sample);
                u.lang = language === 'ur' ? 'ur-PK' : 'en-US';
                u.pitch = voiceGender === 'female' ? 1.15 : 0.88;
                u.onstart = () => backgroundAudioEngine.setAiSpeaking(true);
                u.onend = () => backgroundAudioEngine.setAiSpeaking(false);
                u.onerror = () => backgroundAudioEngine.setAiSpeaking(false);
                window.speechSynthesis.speak(u);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#065F46]"
            >
              <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
              Preview {voiceGender === 'male' ? 'Male' : 'Female'} Voice Sample
            </button>
          </div>
        )}

        {/* Step 3: Optional Personal Reference Image */}
        {step === 3 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-600" />
              <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
                Personal Reference Image (Optional)
              </h3>
            </div>
            <p className="text-xs text-[#375B49]">
              Optionally attach a Personal Reference Image for your workspace sessions. You can preview, replace, delete, or skip this anytime.
            </p>

            <input
              ref={imgInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void handleReferenceUpload(e.target.files?.[0])}
            />

            {imgError && (
              <div className="rounded-lg bg-red-50 border border-red-300 px-3 py-2 text-xs text-red-700">
                {imgError}
              </div>
            )}

            {refImageUrl ? (
              <div className="rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] p-3 flex items-center gap-4">
                <img
                  src={refImageUrl}
                  alt="Personal Reference Image"
                  className="w-20 h-20 rounded-xl object-cover border border-[#6EE7B7]"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="text-xs font-medium text-[#0F2D20] truncate">
                    {refImageName || 'Personal Reference Image'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => imgInputRef.current?.click()}
                      className="px-3 py-1 rounded-lg bg-white border border-[#BDE6CC] text-xs text-[#065F46] hover:border-[#34D399]"
                    >
                      Replace
                    </button>
                    <button
                      onClick={() => {
                        setRefImageUrl('');
                        setRefImageName('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-red-50 border border-red-300 text-xs text-red-700"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                onClick={() => imgInputRef.current?.click()}
                className="w-full py-6 rounded-xl border border-dashed border-[#6EE7B7] bg-[#F7FCF9] hover:border-[#10B981] flex flex-col items-center gap-2 text-xs text-[#065F46]"
              >
                <Upload className="w-5 h-5 text-emerald-600" />
                <span>Upload Personal Reference Image</span>
              </button>
            )}
          </div>
        )}

        {/* Step 4: Real Background Audio Setup */}
        {step === 4 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-emerald-600" />
              <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
                Background Soundtrack (Real Audio Only)
              </h3>
            </div>
            <p className="text-xs text-[#375B49] leading-relaxed">
              SENTEX plays your authorized background soundtrack seamlessly in the background and automatically lowers volume whenever SENTEX speaks. You can also upload a different <strong className="text-[#0F2D20]">.mp3</strong> or <strong className="text-[#0F2D20]">.wav</strong> file below.
            </p>

            <input
              ref={audioInputRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/mp3,audio/*"
              className="hidden"
              onChange={(e) => void handleAudioUpload(e.target.files?.[0])}
            />

            <div className="rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-[#0F2D20]">
                  {audioSnap.hasAsset ? (
                    <span className="text-emerald-700 font-medium">
                      Loaded: {audioSnap.assetName}
                    </span>
                  ) : (
                    <span className="text-amber-700">
                      No authorized MP3/WAV soundtrack loaded yet.
                    </span>
                  )}
                </div>
                <button
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] text-[#064E3B] text-xs font-semibold border border-[#6EE7B7]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Select MP3 / WAV
                </button>
              </div>

              {audioSnap.hasAsset && (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-[#375B49] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={audioSnap.enabled}
                      onChange={(e) => void backgroundAudioEngine.setEnabled(e.target.checked)}
                      className="accent-emerald-600"
                    />
                    Music {audioSnap.enabled ? 'ON' : 'OFF'}
                  </label>
                  <input
                    type="range"
                    min={0.05}
                    max={0.6}
                    step={0.02}
                    value={audioSnap.volume}
                    onChange={(e) => backgroundAudioEngine.setVolume(Number(e.target.value))}
                    className="w-36 accent-emerald-600"
                  />
                </div>
              )}

              {audioNotice && <div className="text-[11px] text-emerald-700">{audioNotice}</div>}
            </div>
          </div>
        )}

        {/* Step 5: Security & Desktop Activation */}
        {step === 5 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
                Desktop Safety &amp; Activation
              </h3>
            </div>
            <div className="rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] p-3.5 text-xs text-[#375B49] space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                Zero-Trust Confirmation Gates Active
              </div>
              <p>
                Destructive file deletions, shell execution, and system power actions always pause for your explicit confirmation before running.
              </p>
            </div>

            {inDesktop && (
              <label className="flex items-center justify-between rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] p-3.5 text-xs text-[#375B49] cursor-pointer">
                <span>Automatically launch SENTEX when Windows starts</span>
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                  className="accent-emerald-600"
                />
              </label>
            )}
          </div>
        )}

        {/* Footer navigation */}
        <div className="flex items-center justify-between pt-2 border-t border-[#BDE6CC]">
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] text-xs text-[#375B49] disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>

          {step < 5 ? (
            <button
              onClick={() => setStep((s) => Math.min(5, s + 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] text-[#064E3B] border border-[#6EE7B7] text-xs font-semibold"
            >
              Next <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              disabled={saving}
              onClick={() => void finishOnboarding()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4ADE80] hover:bg-[#22C55E] text-[#064E3B] text-xs font-semibold disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Activating...' : 'Activate SENTEX'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
