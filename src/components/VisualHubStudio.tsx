import { useState } from 'react';
import {
  Image as ImageIcon,
  Wand2,
  ScanSearch,
  Upload,
  Download,
  Sparkles,
} from 'lucide-react';

interface VisualHubStudioProps {
  onSendImageToChat: (base64: string, mimeType: string, name: string, analysis?: string) => void;
  onLogEvent: (action: string, detail: string) => void;
}

export function VisualHubStudio({
  onSendImageToChat,
  onLogEvent,
}: VisualHubStudioProps) {
  const [tab, setTab] = useState<'analyze' | 'generate'>('analyze');
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [uploadedBase64, setUploadedBase64] = useState<string | null>(null);
  const [uploadedMime, setUploadedMime] = useState<string>('image/png');
  const [uploadedName, setUploadedName] = useState<string>('image.png');
  const [analyzePrompt, setAnalyzePrompt] = useState(
    'Analyze this image thoroughly, extract any visible text/data, and suggest actionable insights.'
  );
  const [analyzeModel, setAnalyzeModel] = useState<
    'gemini-4-neon' | 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite' | 'gemini-4-carbon'
  >('gemini-4-neon');
  const [analysisResult, setAnalysisResult] = useState('');
  const [analyzing, setAnalyzing] = useState(false);

  const [genPrompt, setGenPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '1:1' | '4:3' | '9:16'>('16:9');
  const [imageSize, setImageSize] = useState<'1K' | '2K'>('1K');
  const [genModel, setGenModel] = useState<string>('gemini-nano-banana-2.1');
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const [header, b64] = dataUrl.split(',');
      const mime = header?.match(/data:(.*?);/)?.[1] || file.type || 'image/png';
      setUploadedPreview(dataUrl);
      setUploadedBase64(b64 || null);
      setUploadedMime(mime);
      setUploadedName(file.name);
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!uploadedBase64) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/analyze-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: uploadedBase64,
          mimeType: uploadedMime,
          prompt: analyzePrompt,
          model: analyzeModel,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Image analysis failed');
      setAnalysisResult(data.text || '');
      onLogEvent('Image Analyzed', `${uploadedName} via ${analyzeModel}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleGenerateOrEdit = async () => {
    if (!genPrompt.trim()) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ai/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: genPrompt,
          aspectRatio,
          imageSize,
          model: genModel,
          sourceImageBase64: uploadedBase64 || undefined,
          sourceMimeType: uploadedBase64 ? uploadedMime : undefined,
        }),
      });
      const data = (await res.json()) as { imageDataUrl?: string; error?: string };
      if (!res.ok || !data.imageDataUrl) {
        throw new Error(data.error || 'Image generation failed');
      }
      setGeneratedUrl(data.imageDataUrl);
      onLogEvent('Image Created/Edited', `Prompt via ${genModel}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="sentex-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#D1FAE5] border border-[#6EE7B7] flex items-center justify-center text-emerald-700">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-[#0F2D20]">
              SENTEX Visual Hub
            </h2>
            <p className="text-xs text-[#4A6F5C]">
              Analyze photos with Gemini Vision or generate &amp; edit visuals with Nano Banana 2.1
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-[#E9F8EF] p-1 rounded-xl border border-[#BDE6CC]">
          <button
            onClick={() => setTab('analyze')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'analyze'
                ? 'bg-[#86EFAC] text-[#064E3B] font-semibold'
                : 'text-[#375B49] hover:text-[#0F2D20]'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            Analyze Image
          </button>
          <button
            onClick={() => setTab('generate')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'generate'
                ? 'bg-[#86EFAC] text-[#064E3B] font-semibold'
                : 'text-[#375B49] hover:text-[#0F2D20]'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            Create &amp; Edit
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-2.5 text-xs text-amber-900">
          {errorMsg}
        </div>
      )}

      {tab === 'analyze' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 sentex-panel rounded-2xl p-4 space-y-3">
            <label className="block border-2 border-dashed border-[#6EE7B7] hover:border-[#10B981] rounded-xl p-5 text-center cursor-pointer transition-colors bg-[#F7FCF9]">
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
              {uploadedPreview ? (
                <img
                  src={uploadedPreview}
                  alt={uploadedName}
                  referrerPolicy="no-referrer"
                  className="max-h-56 mx-auto rounded-lg object-contain"
                />
              ) : (
                <div className="space-y-2 py-6">
                  <Upload className="w-7 h-7 text-emerald-600 mx-auto" />
                  <div className="text-xs font-medium text-[#0F2D20]">
                    Upload a photo or screenshot to analyze
                  </div>
                  <div className="text-[11px] text-[#5A7F6C]">PNG, JPG, WEBP supported</div>
                </div>
              )}
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#375B49]">Vision Model</span>
                <select
                  value={analyzeModel}
                  onChange={(e) =>
                    setAnalyzeModel(
                      e.target.value as
                        | 'gemini-4-neon'
                        | 'gemini-4-hydrogen'
                        | 'gemini-3.1-flash-lite'
                        | 'gemini-4-carbon'
                    )
                  }
                  className="rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-2.5 py-1 text-xs text-[#0F2D20]"
                >
                  <option value="gemini-4-neon">Gemini 4 Neon</option>
                  <option value="gemini-4-hydrogen">Gemini 4 Hydrogen</option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite</option>
                  <option value="gemini-4-carbon">Gemini 4 Carbon</option>
                </select>
              </div>
              <textarea
                rows={3}
                value={analyzePrompt}
                onChange={(e) => setAnalyzePrompt(e.target.value)}
                className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] p-2.5 text-xs text-[#0F2D20] resize-none"
              />
              <div className="flex gap-2">
                <button
                  onClick={handleAnalyze}
                  disabled={!uploadedBase64 || analyzing}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] text-[#064E3B] border border-[#6EE7B7] text-xs font-semibold disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {analyzing ? 'Analyzing...' : 'Run Vision Analysis'}
                </button>
                {uploadedBase64 && (
                  <button
                    onClick={() =>
                      onSendImageToChat(
                        uploadedBase64,
                        uploadedMime,
                        uploadedName,
                        analysisResult
                      )
                    }
                    className="px-3 py-2 rounded-lg border border-[#BDE6CC] bg-[#F7FCF9] text-xs text-[#065F46] hover:bg-[#E9F8EF] whitespace-nowrap"
                  >
                    Attach to Chat
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="xl:col-span-7 sentex-panel rounded-2xl p-4 space-y-2">
            <h3 className="font-display text-sm font-semibold text-[#0F2D20]">
              Visual Understanding Output
            </h3>
            {analysisResult ? (
              <div className="rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] p-4 text-xs text-[#0F2D20] leading-relaxed whitespace-pre-wrap max-h-96 overflow-y-auto">
                {analysisResult}
              </div>
            ) : (
              <div className="h-64 flex items-center justify-center text-xs text-[#4A6F5C]">
                Upload an image and click Run Vision Analysis to extract structured insights.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 sentex-panel rounded-2xl p-4 space-y-3">
            <textarea
              rows={4}
              placeholder="Describe the image to create, or describe edits to apply to your uploaded photo..."
              value={genPrompt}
              onChange={(e) => setGenPrompt(e.target.value)}
              className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] p-3 text-xs text-[#0F2D20] placeholder:text-[#648876] resize-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-[#4A6F5C]">Model</label>
                <select
                  value={genModel}
                  onChange={(e) => setGenModel(e.target.value)}
                  className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-2.5 py-1.5 text-xs text-[#0F2D20]"
                >
                  <option value="gemini-nano-banana-2.1">gemini-nano-banana-2.1</option>
                  <option value="gemini-3.1-flash-image">gemini-3.1-flash-image</option>
                  <option value="gemini-3.1-flash-lite-image">gemini-3.1-flash-lite-image</option>
                  <option value="gemini-2.5-flash-image">gemini-2.5-flash-image</option>
                  <option value="gemini-3-pro-image">gemini-3-pro-image</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-[#4A6F5C]">Aspect Ratio</label>
                <select
                  value={aspectRatio}
                  onChange={(e) =>
                    setAspectRatio(e.target.value as '16:9' | '1:1' | '4:3' | '9:16')
                  }
                  className="w-full rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-2.5 py-1.5 text-xs text-[#0F2D20]"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="4:3">4:3 Standard</option>
                  <option value="9:16">9:16 Portrait</option>
                </select>
              </div>
            </div>

            {genModel === 'gemini-nano-banana-2.1' && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#375B49]">Resolution</span>
                <div className="flex gap-1.5">
                  {(['1K', '2K'] as const).map((sz) => (
                    <button
                      key={sz}
                      onClick={() => setImageSize(sz)}
                      className={`px-3 py-1 rounded text-xs font-medium ${
                        imageSize === sz
                          ? 'bg-[#86EFAC] text-[#064E3B] font-semibold'
                          : 'bg-[#F7FCF9] text-[#375B49] border border-[#BDE6CC]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="text-[11px] text-[#5A7F6C]">
              {uploadedBase64
                ? `Editing reference attached: ${uploadedName}`
                : 'Tip: Upload an image in Analyze tab if you want to edit an existing photo.'}
            </div>

            <button
              onClick={handleGenerateOrEdit}
              disabled={!genPrompt.trim() || generating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#86EFAC] hover:bg-[#4ADE80] text-[#064E3B] border border-[#6EE7B7] text-xs font-semibold disabled:opacity-50"
            >
              <Wand2 className="w-4 h-4" />
              {generating ? 'Rendering Visual...' : uploadedBase64 ? 'Edit Image' : 'Generate Image'}
            </button>
          </div>

          <div className="xl:col-span-7 sentex-panel rounded-2xl p-4 flex flex-col items-center justify-center min-h-[300px] gap-3">
            {generatedUrl ? (
              <>
                <img
                  src={generatedUrl}
                  alt="Generated SENTEX visual"
                  referrerPolicy="no-referrer"
                  className="max-h-80 rounded-xl border border-[#BDE6CC] object-contain"
                />
                <a
                  href={generatedUrl}
                  download={`sentex_visual_${Date.now()}.png`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] text-xs text-[#065F46] hover:border-[#34D399]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Visual
                </a>
              </>
            ) : (
              <p className="text-xs text-[#4A6F5C] text-center max-w-sm">
                Enter a prompt to create high-resolution imagery with Nano Banana 2.1.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
