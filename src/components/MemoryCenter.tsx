import { useState } from 'react';
import {
  Brain,
  Plus,
  Search,
  Pin,
  Trash2,
  Edit3,
  Download,
  Check,
  X,
} from 'lucide-react';
import type { MemoryItem } from '../types/sentex';

interface MemoryCenterProps {
  memories: MemoryItem[];
  onAddMemory: (item: Omit<MemoryItem, 'id' | 'userId'>) => Promise<void>;
  onUpdateMemory: (id: string, patch: Partial<MemoryItem>) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
}

const CATEGORIES: Array<{ id: MemoryItem['category']; label: string }> = [
  { id: 'personal', label: 'Personal Info' },
  { id: 'preference', label: 'Preferences' },
  { id: 'project', label: 'Projects' },
  { id: 'instruction', label: 'Instructions' },
  { id: 'work_history', label: 'Work History' },
  { id: 'file_ref', label: 'Saved Files' },
];

export function MemoryCenter({
  memories,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
}: MemoryCenterProps) {
  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | 'long_term' | 'short_term'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('instruction');
  const [tier, setTier] = useState<MemoryItem['tier']>('long_term');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');

  const filtered = memories.filter((m) => {
    if (tierFilter !== 'all' && m.tier !== tierFilter) return false;
    if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      await onAddMemory({
        title: title.trim(),
        content: content.trim(),
        category,
        tier,
        pinned: tier === 'long_term',
      });
      setTitle('');
      setContent('');
    } finally {
      setSaving(false);
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(memories, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sentex_memory_export_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header + Export */}
      <div className="sentex-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#081B32] border border-[#07518A] flex items-center justify-center text-[#00C8FF]">
            <Brain className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-[#F1F7FF]">
              SENTEX Memory Center
            </h2>
            <p className="text-xs text-[#91B8DC]">
              Long-term &amp; short-term context injected into SENTEX reasoning ·{' '}
              <span className="font-mono-tabular text-[#00C8FF] font-semibold">{memories.length}</span> records
            </p>
          </div>
        </div>

        <button
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#07518A] bg-[#071D38] hover:border-[#00C8FF] text-xs font-medium text-[#F1F7FF] transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 text-[#00C8FF]" />
          Export Memory JSON
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Remember This Form */}
        <form
          onSubmit={handleCreate}
          className="xl:col-span-4 sentex-panel rounded-2xl p-4 space-y-3 h-fit"
        >
          <h3 className="font-display text-sm font-semibold text-[#F1F7FF]">
            Remember This
          </h3>
          <p className="text-xs text-[#91B8DC]">
            Save an instruction, preference, or project fact. You can also say &ldquo;SENTEX, remember this&rdquo; in chat.
          </p>

          <input
            type="text"
            placeholder="Memory title (e.g. Company Report Format)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
          />

          <textarea
            rows={4}
            placeholder="Details SENTEX should recall..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            maxLength={4000}
            className="w-full rounded-lg bg-[#071D38] border border-[#07518A] px-3 py-2 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF] resize-none"
          />

          <div className="grid grid-cols-2 gap-2">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
              className="rounded-lg bg-[#071D38] border border-[#07518A] px-2.5 py-2 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id} className="bg-[#071D38] text-[#F1F7FF]">
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={tier}
              onChange={(e) => setTier(e.target.value as MemoryItem['tier'])}
              className="rounded-lg bg-[#071D38] border border-[#07518A] px-2.5 py-2 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
            >
              <option value="long_term" className="bg-[#071D38] text-[#F1F7FF]">Long-Term</option>
              <option value="short_term" className="bg-[#071D38] text-[#F1F7FF]">Short-Term</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving || !title.trim() || !content.trim()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-[#007BFF] to-[#00C8FF] hover:opacity-90 text-[#F1F7FF] border border-[#07518A] text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shadow-md shadow-[#006BFF]/20"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save to Memory'}
          </button>
        </form>

        {/* Memory List + Search/Filters */}
        <div className="xl:col-span-8 sentex-panel rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-[#91B8DC] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search memories..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg bg-[#071D38] border border-[#07518A] pl-8 pr-3 py-1.5 text-xs text-[#F1F7FF] placeholder:text-[#6486A8] focus:outline-none focus:border-[#00C8FF]"
              />
            </div>

            <div className="flex items-center gap-1 bg-[#081B32] p-1 rounded-lg border border-[#07518A]">
              {(['all', 'long_term', 'short_term'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTierFilter(t)}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    tierFilter === t
                      ? 'bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-[#F1F7FF] font-semibold'
                      : 'text-[#91B8DC] hover:text-[#F1F7FF]'
                  }`}
                >
                  {t === 'all' ? 'All' : t === 'long_term' ? 'Long-Term' : 'Short-Term'}
                </button>
              ))}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg bg-[#071D38] border border-[#07518A] px-2.5 py-1.5 text-xs text-[#F1F7FF] focus:outline-none focus:border-[#00C8FF]"
            >
              <option value="all" className="bg-[#071D38] text-[#F1F7FF]">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id} className="bg-[#071D38] text-[#F1F7FF]">
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#91B8DC]">
              No matching memories found. Add a memory on the left or tell SENTEX &ldquo;Remember this&rdquo; in chat.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
              {filtered.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl bg-[#071D38] border border-[#07518A] p-3 space-y-2"
                >
                  {editingId === m.id ? (
                    <div className="space-y-2">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded bg-[#081B32] border border-[#00C8FF] px-2.5 py-1.5 text-xs text-[#F1F7FF]"
                      />
                      <textarea
                        rows={3}
                        value={editContent}
                        onChange={(e) => setEditContent(e.target.value)}
                        className="w-full rounded bg-[#081B32] border border-[#00C8FF] px-2.5 py-1.5 text-xs text-[#F1F7FF] resize-none"
                      />
                      <div className="flex items-center gap-2 justify-end">
                        <button
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#081B32] border border-[#07518A] text-xs text-[#91B8DC]"
                        >
                          <X className="w-3 h-3" /> Cancel
                        </button>
                        <button
                          onClick={async () => {
                            await onUpdateMemory(m.id, {
                              title: editTitle,
                              content: editContent,
                            });
                            setEditingId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-gradient-to-r from-[#007BFF] to-[#00C8FF] text-xs font-semibold text-[#F1F7FF]"
                        >
                          <Check className="w-3 h-3" /> Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold text-[#F1F7FF]">{m.title}</h4>
                          <div className="text-[11px] text-[#91B8DC] flex items-center gap-1.5 mt-0.5">
                            <span className="capitalize">{m.category.replace('_', ' ')}</span>
                            <span aria-hidden="true">·</span>
                            <span>{m.tier === 'long_term' ? 'Long-Term' : 'Short-Term'}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => onUpdateMemory(m.id, { pinned: !m.pinned })}
                            title="Pin memory"
                            className={`p-1.5 rounded hover:bg-[#081B32] transition-colors ${
                              m.pinned ? 'text-[#00C8FF]' : 'text-[#6486A8]'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => {
                              setEditingId(m.id);
                              setEditTitle(m.title);
                              setEditContent(m.content);
                            }}
                            title="Edit memory"
                            className="p-1.5 rounded text-[#91B8DC] hover:text-[#F1F7FF] hover:bg-[#081B32] transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteMemory(m.id)}
                            title="Delete memory"
                            className="p-1.5 rounded text-[#91B8DC] hover:text-red-400 hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-[#91B8DC] leading-relaxed whitespace-pre-wrap">
                        {m.content}
                      </p>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
