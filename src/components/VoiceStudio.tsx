import { Mic, MicOff, Trash2, Radio, Volume2 } from 'lucide-react';
import { BrainCoreSphere } from './BrainCoreSphere';
import type { VoiceTranscriptEntry } from '../hooks/useSentexVoice';

export type { VoiceTranscriptEntry };

export interface SharedVoiceController {
  connected: boolean;
  connecting: boolean;
  aiSpeaking: boolean;
  aiThinking: boolean;
  audioLevel: number;
  errorMsg: string | null;
  neuralTtsStatus?: 'ready' | 'browser_fallback';
  transcripts: VoiceTranscriptEntry[];
  clearTranscripts: () => void;
  startSession: () => Promise<void> | void;
  stopSession: () => void;
  toggleSession: () => void;
  speakText?: (
    displayText: string,
    targetVoiceName?: string,
    genderOverride?: 'male' | 'female',
    spokenUrduOverride?: string
  ) => Promise<void>;
  unlockSpeech?: () => void;
}

interface VoiceStudioProps {
  voiceGender: 'male' | 'female';
  language: 'en' | 'ur' | 'roman-ur';
  wakeWordEnabled: boolean;
  onUpdatePrefs: (patch: {
    voiceGender?: 'male' | 'female';
    voiceName?: string;
    voiceSpeed?: number;
    language?: 'en' | 'ur' | 'roman-ur';
    wakeWordEnabled?: boolean;
  }) => void;
  voice: SharedVoiceController;
}

export function VoiceStudio({
  voiceGender,
  language,
  wakeWordEnabled,
  onUpdatePrefs,
  voice,
}: VoiceStudioProps) {
  const {
    connected,
    connecting,
    aiSpeaking,
    aiThinking,
    audioLevel,
    errorMsg,
    neuralTtsStatus = 'ready',
    transcripts,
    clearTranscripts,
    startSession,
    stopSession,
    speakText,
    unlockSpeech,
  } = voice;

  const handleTestVoice = () => {
    unlockSpeech?.();
    const isFemale = voiceGender === 'female';
    const sampleDisplay =
      language === 'en'
        ? isFemale
          ? 'Hello! SENTEX female voice agent Kore is ready.'
          : 'Hello! SENTEX male voice agent Charon is ready.'
        : isFemale
          ? 'Assalam-o-Alaikum! Main SENTEX ki female voice agent Kore hoon.'
          : 'Assalam-o-Alaikum! Main SENTEX ka male voice agent Charon hoon.';
    const sampleUrdu = isFemale
      ? 'السلام علیکم! میں سینٹیکس کی فیمیل وائس ایجنٹ کورے ہوں۔'
      : 'السلام علیکم! میں سینٹیکس کا میل وائس ایجنٹ کیرون ہوں۔';
    void speakText?.(
      sampleDisplay,
      isFemale ? 'Kore' : 'Charon',
      voiceGender,
      sampleUrdu
    );
  };

  return (
    <div className="space-y-4">
      <div className="sentex-panel rounded-2xl p-5 flex flex-col items-center justify-between gap-4">
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold tracking-wider text-emerald-700 uppercase">
              SENTEX Voice Core
            </span>
            <span className="text-[#4A6F5C]">
              · {voiceGender === 'male' ? 'Male (Charon)' : 'Female (Kore)'} ·{' '}
              {neuralTtsStatus === 'ready' ? 'Neural + Fallback TTS' : 'Browser Speech Synthesis'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="inline-flex rounded-lg bg-[#E9F8EF] border border-[#BDE6CC] p-0.5">
              {(['male', 'female'] as const).map((g) => (
                <button
                  key={g}
                  onClick={() =>
                    onUpdatePrefs({
                      voiceGender: g,
                      voiceName: g === 'female' ? 'Kore' : 'Charon',
                    })
                  }
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                    voiceGender === g
                      ? 'bg-[#86EFAC] text-[#064E3B] font-semibold'
                      : 'text-[#375B49] hover:text-[#0F2D20]'
                  }`}
                >
                  {g === 'male' ? 'Male' : 'Female'}
                </button>
              ))}
            </div>

            <button
              onClick={handleTestVoice}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-[11px] text-[#065F46]"
            >
              <Volume2 className="w-3 h-3 text-emerald-600" />
              Test Voice
            </button>

            <button
              onClick={() => onUpdatePrefs({ wakeWordEnabled: !wakeWordEnabled })}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                wakeWordEnabled
                  ? 'bg-[#D1FAE5] border-[#34D399] text-[#065F46]'
                  : 'bg-[#F7FCF9] border-[#BDE6CC] text-[#4A6F5C]'
              }`}
            >
              <Radio className="w-3 h-3" />
              {wakeWordEnabled ? 'Hey SENTEX Active' : 'Enable Hey SENTEX'}
            </button>
          </div>
        </div>

        <BrainCoreSphere
          status={
            connected
              ? aiSpeaking
                ? 'speaking'
                : aiThinking
                  ? 'thinking'
                  : 'listening'
              : connecting
                ? 'thinking'
                : 'online'
          }
          audioLevel={audioLevel}
          size={196}
        />

        <div className="text-center space-y-1 max-w-md">
          <div className="font-display text-lg font-semibold tracking-widest text-[#0F2D20]">
            S E N T E X · VOICE
          </div>
          {connected && (
            <div className="text-xs text-emerald-700 font-medium">
              {aiSpeaking
                ? 'Speaking reply aloud...'
                : aiThinking
                  ? 'Thinking...'
                  : 'Listening in any language...'}
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="w-full max-w-lg rounded-lg bg-red-50 border border-red-300 px-3 py-2 text-xs text-red-700 text-center">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2.5 w-full max-w-lg">
          {!connected ? (
            <button
              onClick={() => startSession()}
              disabled={connecting}
              className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#86EFAC] hover:bg-[#4ADE80] text-[#064E3B] font-semibold text-sm transition-colors disabled:opacity-60 whitespace-nowrap border border-[#6EE7B7]"
            >
              <Mic className="w-4 h-4" />
              {connecting ? 'Connecting Voice...' : 'Start Voice Conversation'}
            </button>
          ) : (
            <button
              onClick={stopSession}
              className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm transition-colors whitespace-nowrap"
            >
              <MicOff className="w-4 h-4" />
              Stop Voice Conversation
            </button>
          )}
        </div>
      </div>

      {/* Live Voice Conversation History */}
      <div className="sentex-panel rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
            Voice Conversation History
          </h3>
          {transcripts.length > 0 && (
            <button
              onClick={clearTranscripts}
              className="inline-flex items-center gap-1.5 text-xs text-[#4A6F5C] hover:text-red-600 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Transcript
            </button>
          )}
        </div>

        {transcripts.length === 0 ? (
          <p className="text-xs text-[#4A6F5C] py-4 text-center">
            Start a voice session to talk with SENTEX in any language. Spoken replies play aloud automatically.
          </p>
        ) : (
          <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
            {transcripts.map((t) => (
              <div
                key={t.id}
                className={`rounded-xl px-3 py-2 text-xs flex items-start justify-between gap-3 ${
                  t.speaker === 'user'
                    ? 'bg-[#DCFCE7] border border-[#86EFAC] text-[#064E3B]'
                    : 'bg-[#F7FCF9] border border-[#BDE6CC] text-[#0F2D20]'
                }`}
              >
                <div>
                  <span className="font-semibold text-emerald-700 mr-2">
                    {t.speaker === 'user' ? 'You:' : 'SENTEX:'}
                  </span>
                  <span>{t.text}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#5A7F6C] shrink-0">
                  {t.time}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
