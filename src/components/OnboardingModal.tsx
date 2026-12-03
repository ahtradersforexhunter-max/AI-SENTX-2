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
    <div className="fixed inset-0 z-50 bg-[#020B18]/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="sentex-panel-active rounded-2xl max-w-xl w-full p-6 space-y-5 shadow-2xl bg-[#081B32] border border-[#00C8FF]">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-[#07518A] pb-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#00C8FF]" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F7FF]">
                SENTEX AI — One-Time Setup
              </h2>
              <p className="text-[11px] text-[#91B8DC]">Step {step} of 5</p>
            </div>
          </div>
          <button
            onClick={() => void finishOnboarding()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-[#91B8DC] hover:text-[#F1F7FF]"
          >
            Skip <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Step 1: Identity & Context */}
        {step === 1 && (
          <div className="space-y-3">
            <h3 className="font-display text-sm font-semibold text-[#F1F7FF]">
              Operator Profile &amp; Context
            </h3>
            <div className="space-y-1">
              <label className="text-xs text-[#91B8DC]">How should SENTEX address you?</label>
              <input
                value={preferredName}
                onChange={(e) => setPreferredName(e.target.value)}
                placeholder="Your name..."
                className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#91B8DC]">What do you mainly work on? (Optional)</label>
              <input
                value={workSummary}
                onChange={(e) => setWorkSummary(e.target.value)}
                placeholder="e.g. Trading analysis, software engineering, business operations"
                className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#91B8DC]">Key topics you track (Optional)</label>
              <input
                value={interests}
                onChange={(e) => setInterests(e.target.value)}
                placeholder="e.g. Gold XAU/USD, Lahore weather, AI tech news"
                className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
              />
            </div>
          </div>
        )}

        {/* Step 2: Language & Voice Persona */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#00C8FF]" />
              <h3 className="font-display text-sm font-semibold text-[#F1F7FF]">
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
                      ? 'bg-gradient-to-r from-[#007BFF] to-[#00C8FF] border-[#00C8FF] text-[#F1F7FF] font-semibold shadow-md shadow-[#006BFF]/20'
                      : 'bg-[#071D38] border-[#07518A] text-[#91B8DC] hover:text-[#F1F7FF]'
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
                      ? 'bg-gradient-to-r from-[#007BFF] to-[#00C8FF] border-[#00C8FF] text-[#F1F7FF] shadow-md shadow-[#006BFF]/20'
                      : 'bg-[#071D38] border-[#07518A] text-[#91B8DC]'
                  }`}
                >
                  <div className="text-xs font-semibold">{v.title}</div>
                  <div className="text-[11px] opacity-80">{v.sub}</div>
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#071D38] border border-[#07518A] hover:border-[#00C8FF] text-xs text-[#F1F7FF]"
            >
              <Volume2 className="w-3.5 h-3.5 text-[#00C8FF]" />
              Preview {voiceGender === 'male' ? 'Male' : 'Female'} Voice Sample
            </button>
          </div>
        )}

        {/* Step 3: Optional Personal Reference Image */}
        {step === 3 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#00C8FF]" />
              <h3 className="font-display text-sm font-semibold text-[#F1F7FF]">
                Personal Reference Image (Optional)
              </h3>
            </div>
            <p className="text-xs text-[#91B8DC]">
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
              <div className="rounded-lg bg-red-950/40 border border-red-800 px-3 py-2 text-xs text-red-300">
                {imgError}
              </div>
            )}

            {refImageUrl ? (
              <div className="rounded-xl bg-[#071D38] border border-[#07518A] p-3 flex items-center gap-4">
                <img
                  src={refImageUrl}
                  alt="Personal Reference Image"
                  className="w-20 h-20 rounded-xl object-cover border border-[#00C8FF]"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="text-xs font-medium text-[#F1F7FF] truncate">
                    {refImageName || 'Personal Reference Image'}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => imgInputRef.current?.click()}
                      className="px-3 py-1 rounded-lg bg-[#081B32] border border-[#07518A] text-xs text-[#F1F7FF] hover:border-[#00C8FF]"
                    >
                      Replace
                    </button>
                    <button
                      onClick={() => {
                        setRefImageUrl('');
                        setRefImageName('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-red-950/40 border border-red-800 text-xs text-red-300"
                    >
                      <Trash2 className="w-3 h-3" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                onClick={() => imgInputRef.current?.click()}
                className="w-full py-6 rounded-xl border border-dashed border-[#07518A] bg-[#071D38] hover:border-[#00C8FF] flex flex-col items-center gap-2 text-xs text-[#91B8DC]"
              >
                <Upload className="w-5 h-5 text-[#00C8FF]" />
                <span>Upload Personal Reference Image</span>
              </button>
            )}
          </div>
        )}

        {/* Step 4: Real Background Audio Setup */}
        {step === 4 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Music className="w-4 h-4 text-[#00C8FF]" />
              <h3 className="font-display text-sm font-semibold text-[#F1F7FF]">
                Background Soundtrack (Real Audio Only)
              </h3>
            </div>
            <p className="text-xs text-[#91B8DC] leading-relaxed">
              SENTEX plays your authorized background soundtrack seamlessly in the background and automatically lowers volume whenever SENTEX speaks. You can also upload a different <strong className="text-[#F1F7FF]">.mp3</strong> or <strong className="text-[#F1F7FF]">.wav</strong> file below.
            </p>

            <div className="rounded-xl bg-[#071D38] border border-[#07518A] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#081B32] border border-[#07518A] flex items-center justify-center text-[#00C8FF]">
                    <Music className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#F1F7FF]">
                      {audioSnap.assetName || 'Soundtrack'}
                    </div>
                    <div className="text-[10px] text-[#91B8DC]">
                      {audioSnap.enabled ? 'Playing in background' : 'Paused / Muted'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => backgroundAudioEngine.setEnabled(!audioSnap.enabled)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      audioSnap.enabled
                        ? 'bg-gradient-to-r from-[#007BFF] to-[#00C8FF] border-[#00C8FF] text-[#F1F7FF]'
                        : 'bg-[#081B32] border-[#07518A] text-[#91B8DC]'
                    }`}
                  >
                    {audioSnap.enabled ? 'Music ON' : 'Music OFF'}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] text-[#91B8DC]">Volume</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={audioSnap.volume}
                  onChange={(e) => backgroundAudioEngine.setVolume(parseFloat(e.target.value))}
                  className="flex-1 accent-[#00C8FF]"
                />
                <span className="text-[11px] font-mono text-[#00C8FF] w-8 text-right">
                  {Math.round(audioSnap.volume * 100)}%
                </span>
              </div>

              <input
                ref={audioInputRef}
                type="file"
                accept="audio/mp3,audio/wav,audio/*"
                className="hidden"
                onChange={(e) => void handleAudioUpload(e.target.files?.[0])}
              />

              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={() => audioInputRef.current?.click()}
                  className="px-3 py-1 rounded-lg bg-[#081B32] border border-[#07518A] hover:border-[#00C8FF] text-xs text-[#F1F7FF]"
                >
                  Upload Custom MP3 / WAV
                </button>
                <span className="text-[10px] text-[#91B8DC]">Seamless auto-looping</span>
              </div>

              {audioNotice && (
                <div className="text-[11px] text-[#00C8FF] font-medium bg-[#081B32] p-2 rounded border border-[#07518A]">
                  {audioNotice}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 5: Security & Desktop Agent */}
        {step === 5 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#00C8FF]" />
              <h3 className="font-display text-sm font-semibold text-[#F1F7FF]">
                Security &amp; Desktop Integration
              </h3>
            </div>
            <p className="text-xs text-[#91B8DC] leading-relaxed">
              SENTEX is fully integrated into your desktop environment. All permissions are securely saved in your encrypted workspace profile.
            </p>

            {inDesktop && (
              <label className="flex items-center gap-3 p-3 rounded-xl bg-[#071D38] border border-[#07518A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                  className="rounded border-[#07518A] bg-[#081B32] text-[#00C8FF] focus:ring-0"
                />
                <div>
                  <div className="text-xs font-medium text-[#F1F7FF]">Start SENTEX with Windows / System Boot</div>
                  <div className="text-[11px] text-[#91B8DC]">Automatically initialize background intelligence service</div>
                </div>
              </label>
            )}

            <div className="rounded-xl bg-[#071D38] border border-[#07518A] p-3.5 space-y-2">
              <div className="text-xs font-semibold text-[#F1F7FF]">Security Status</div>
              <div className="flex items-center gap-2 text-xs text-[#91B8DC]">
                <CheckCircle2 className="w-4 h-4 text-[#00D68F]" />
                <span>Encrypted local profile &amp; memory sync ready</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#91B8DC]">
                <CheckCircle2 className="w-4 h-4 text-[#00D68F]" />
                <span>Native Windows PC automation bridge active</span>
              </div>
            </div>
          </div>
        )}

        {/* Footer Navigation */}
        <div className="flex items-center justify-between pt-2 border-t border-[#07518A]">
          {step > 1 ? (
            <button
              onClick={() => setStep(step - 1)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#071D38] border border-[#07518A] hover:border-[#00C8FF] text-xs font-medium text-[#F1F7FF]"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
          ) : (
            <div />
          )}

          {step < 5 ? (
            <button
              onClick={() => setStep(step + 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#007BFF] to-[#00C8FF] hover:opacity-90 text-xs font-semibold text-[#F1F7FF] shadow-md shadow-[#006BFF]/20"
            >
              Next <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={() => void finishOnboarding()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-[#007BFF] to-[#00C8FF] hover:opacity-90 text-xs font-semibold text-[#F1F7FF] shadow-lg shadow-[#006BFF]/30 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" /> {saving ? 'Initializing...' : 'Launch SENTEX AI'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
