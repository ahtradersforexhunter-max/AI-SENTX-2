import { useCallback, useEffect, useState } from 'react';
import {
  Folder,
  FileText,
  Plus,
  FolderPlus,
  Trash2,
  Download,
  RefreshCw,
  ArrowUp,
  Monitor,
  FileSpreadsheet,
  Globe,
  ShieldAlert,
  Terminal,
  Save,
  Laptop,
  Camera,
  ExternalLink,
  HardDrive,
} from 'lucide-react';
import type { TaskRecord, WorkspaceSettings } from '../types/sentex';
import {
  callLocalLaptopAgent,
  checkLocalLaptopAgent,
  getDesktopAutoStart,
  isDesktopAppEnvironment,
  setDesktopAutoStart,
  type LaptopAgentHealth,
  type PendingLaptopConfirmation,
} from '../lib/commandExecutor';

interface WorkspaceEntry {
  name: string;
  path: string;
  type: 'folder' | 'file';
  size: number;
  updatedAt?: string;
}

interface PcControlWorkspaceProps {
  settings: WorkspaceSettings;
  laptopHealth?: LaptopAgentHealth;
  onRefreshLaptopHealth?: (allowReconnect?: boolean) => Promise<LaptopAgentHealth | void>;
  externalScreenshot?: string | null;
  onRequestSensitiveAction?: (conf: PendingLaptopConfirmation) => Promise<void>;
  onDispatchCommand: (
    title: string,
    command: string,
    actionType: TaskRecord['actionType'],
    requiresApproval: boolean
  ) => Promise<string | void>;
  onLogEvent: (
    action: string,
    detail: string,
    status?: 'allowed' | 'blocked' | 'approved' | 'executed'
  ) => void;
}

function joinTargetPath(baseDir: string, name: string, isDesktop: boolean): string {
  const cleanName = name.trim();
  if (!baseDir) return cleanName;
  if (isDesktop && baseDir.includes('\\')) {
    return `${baseDir.replace(/\\+$/, '')}\\${cleanName}`;
  }
  return `${baseDir.replace(/\/+$/, '')}/${cleanName}`;
}

function getParentDirectory(dirPath: string): string {
  if (!dirPath) return '';
  const trimmed = dirPath.replace(/[\\/]+$/, '');
  const lastSlash = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (lastSlash <= 0) return '';
  const parent = trimmed.slice(0, lastSlash);
  if (/^[A-Za-z]:$/.test(parent)) {
    return `${parent}\\`;
  }
  return parent;
}

export function PcControlWorkspace({
  settings,
  laptopHealth,
  onRefreshLaptopHealth,
  externalScreenshot,
  onRequestSensitiveAction,
  onDispatchCommand,
  onLogEvent,
}: PcControlWorkspaceProps) {
  const inDesktopApp = isDesktopAppEnvironment();
  const [storageTarget, setStorageTarget] = useState<'sandbox' | 'laptop'>('sandbox');
  const [currentPath, setCurrentPath] = useState('');
  const [items, setItems] = useState<WorkspaceEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [selectedFileSource, setSelectedFileSource] = useState<'sandbox' | 'laptop'>('sandbox');
  const [fileContent, setFileContent] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [shellCommandInput, setShellCommandInput] = useState('');
  const [pendingDelete, setPendingDelete] = useState<{
    path: string;
    target: 'sandbox' | 'laptop';
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [localAgentStatus, setLocalAgentStatus] = useState<LaptopAgentHealth>({
    online: false,
    status: 'offline',
  });
  const [checkingAgent, setCheckingAgent] = useState(false);
  const [autoStartEnabled, setAutoStartEnabled] = useState(false);
  const [laptopScreenshot, setLaptopScreenshot] = useState<string | null>(null);

  const agentStatus = laptopHealth ?? localAgentStatus;
  const resolvedConnectionStatus =
    agentStatus.status || (agentStatus.online ? 'connected' : 'offline');

  const refreshAgentStatus = useCallback(async () => {
    setCheckingAgent(true);
    if (onRefreshLaptopHealth) {
      const res = await onRefreshLaptopHealth(true);
      if (res) setLocalAgentStatus(res);
    } else {
      const info = await checkLocalLaptopAgent({ allowReconnect: true });
      setLocalAgentStatus(info);
    }
    if (inDesktopApp) {
      const as = await getDesktopAutoStart();
      setAutoStartEnabled(as);
    }
    setCheckingAgent(false);
  }, [inDesktopApp, onRefreshLaptopHealth]);

  const loadDirectory = useCallback(
    async (dirPath: string, targetOverride?: 'sandbox' | 'laptop') => {
      const activeTarget = targetOverride ?? storageTarget;
      setLoading(true);
      setErrorMsg(null);
      try {
        if (activeTarget === 'laptop') {
          const requestedPath = dirPath || 'Desktop';
          const res = await callLocalLaptopAgent(
            'list_dir',
            { path: requestedPath },
            { approved: true }
          );
          if (!res.ok) {
            throw new Error(
              res.error || 'Native PC control requires the installed SENTEX Desktop Application.'
            );
          }
          const rawItems = Array.isArray(res.data?.items)
            ? (res.data.items as WorkspaceEntry[])
            : [];
          rawItems.sort((a, b) =>
            a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1
          );
          setItems(rawItems);
          setCurrentPath(typeof res.data?.path === 'string' ? res.data.path : requestedPath);
        } else {
          const res = await fetch(`/api/pc-agent/files?path=${encodeURIComponent(dirPath)}`);
          const data = (await res.json()) as { items?: WorkspaceEntry[]; error?: string };
          if (!res.ok) throw new Error(data.error || 'Failed to read workspace');
          setItems(data.items || []);
          setCurrentPath(dirPath);
        }
      } catch (err) {
        setItems([]);
        setErrorMsg(err instanceof Error ? err.message : 'Unable to read directory');
      } finally {
        setLoading(false);
      }
    },
    [storageTarget]
  );

  useEffect(() => {
    void loadDirectory('', 'sandbox');
    if (!laptopHealth) {
      void refreshAgentStatus();
    } else if (inDesktopApp) {
      void getDesktopAutoStart().then(setAutoStartEnabled);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleAutoStart = async () => {
    if (!inDesktopApp) return;
    const res = await setDesktopAutoStart(!autoStartEnabled);
    setAutoStartEnabled(res.autoStartEnabled);
    onLogEvent(
      'Windows Startup Setting',
      res.autoStartEnabled ? 'Auto-start enabled' : 'Auto-start disabled',
      'executed'
    );
  };

  const handleSwitchTarget = (nextTarget: 'sandbox' | 'laptop') => {
    setStorageTarget(nextTarget);
    setSelectedFile(null);
    setFileContent('');
    setStatusNote(null);
    setErrorMsg(null);
    void loadDirectory(nextTarget === 'laptop' ? 'Desktop' : '', nextTarget);
  };

  const openFile = async (entry: WorkspaceEntry) => {
    if (entry.type === 'folder') {
      void loadDirectory(entry.path);
      return;
    }
    setErrorMsg(null);
    try {
      if (storageTarget === 'laptop') {
        const res = await callLocalLaptopAgent(
          'read_file',
          { path: entry.path },
          { approved: true }
        );
        if (!res.ok) {
          throw new Error(res.error || 'Cannot read desktop file');
        }
        setSelectedFile(typeof res.data?.path === 'string' ? res.data.path : entry.path);
        setSelectedFileSource('laptop');
        setFileContent(typeof res.data?.content === 'string' ? res.data.content : '');
      } else {
        const res = await fetch('/api/pc-agent/file', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'read', targetPath: entry.path }),
        });
        const data = (await res.json()) as { content?: string; error?: string };
        if (!res.ok) throw new Error(data.error || 'Cannot read file');
        setSelectedFile(entry.path);
        setSelectedFileSource('sandbox');
        setFileContent(data.content || '');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open file');
    }
  };

  const handleSaveFile = async () => {
    if (!selectedFile) return;
    if (!settings.allowFileManager || settings.emergencyStopActive) {
      setErrorMsg('File Manager permission is disabled or Emergency Stop is active.');
      return;
    }
    setErrorMsg(null);
    setStatusNote(null);

    if (selectedFileSource === 'laptop') {
      const res = await callLocalLaptopAgent(
        'write_file',
        { path: selectedFile, content: fileContent },
        { approved: true }
      );
      if (!res.ok) {
        setErrorMsg(res.error || 'Unable to save desktop file.');
        return;
      }
      setStatusNote(`Saved on PC: ${selectedFile}`);
      onLogEvent('Desktop File Updated', selectedFile, 'executed');
      void loadDirectory(currentPath, 'laptop');
      return;
    }

    const res = await fetch('/api/pc-agent/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'write',
        targetPath: selectedFile,
        content: fileContent,
      }),
    });
    if (res.ok) {
      setStatusNote(`Saved ${selectedFile}`);
      onLogEvent('File Updated', selectedFile, 'executed');
      void loadDirectory(currentPath, 'sandbox');
    } else {
      setErrorMsg('Failed to save workspace file.');
    }
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    if (!settings.allowFileManager || settings.emergencyStopActive) {
      setErrorMsg('File Manager permission is disabled or Emergency Stop is active.');
      return;
    }
    setErrorMsg(null);
    setStatusNote(null);
    const target = joinTargetPath(currentPath, newFolderName, storageTarget === 'laptop');

    if (storageTarget === 'laptop') {
      const res = await callLocalLaptopAgent('mkdir', { path: target }, { approved: true });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not create folder on desktop.');
        return;
      }
      setNewFolderName('');
      setStatusNote(`Created desktop folder: ${typeof res.data?.path === 'string' ? res.data.path : target}`);
      onLogEvent('Desktop Folder Created', target, 'executed');
      void loadDirectory(currentPath, 'laptop');
      return;
    }

    const res = await fetch('/api/pc-agent/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mkdir', targetPath: target }),
    });
    if (res.ok) {
      setNewFolderName('');
      setStatusNote(`Created folder ${target}`);
      onLogEvent('Folder Created', target, 'executed');
      void loadDirectory(currentPath, 'sandbox');
    } else {
      setErrorMsg('Failed to create workspace folder.');
    }
  };

  const handleCreateFile = async () => {
    if (!newFileName.trim()) return;
    if (!settings.allowFileManager || settings.emergencyStopActive) {
      setErrorMsg('File Manager permission is disabled or Emergency Stop is active.');
      return;
    }
    setErrorMsg(null);
    setStatusNote(null);
    const target = joinTargetPath(currentPath, newFileName, storageTarget === 'laptop');
    const defaultContent = newFileName.endsWith('.csv')
      ? 'Item,Category,Value,Status\nSample Row,Operations,1000,Active\n'
      : `# ${newFileName.trim()}\nCreated by SENTEX AI File Manager\n`;

    if (storageTarget === 'laptop') {
      const res = await callLocalLaptopAgent(
        'write_file',
        { path: target, content: defaultContent },
        { approved: true }
      );
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not create file on desktop.');
        return;
      }
      const createdPath = typeof res.data?.path === 'string' ? res.data.path : target;
      setNewFileName('');
      setStatusNote(`Created desktop file: ${createdPath}`);
      onLogEvent('Desktop File Created', createdPath, 'executed');
      void loadDirectory(currentPath, 'laptop');
      setSelectedFile(createdPath);
      setSelectedFileSource('laptop');
      setFileContent(defaultContent);
      return;
    }

    const res = await fetch('/api/pc-agent/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'write', targetPath: target, content: defaultContent }),
    });
    if (res.ok) {
      setNewFileName('');
      setStatusNote(`Created ${target}`);
      onLogEvent('File Created', target, 'executed');
      void loadDirectory(currentPath, 'sandbox');
      setSelectedFile(target);
      setSelectedFileSource('sandbox');
      setFileContent(defaultContent);
    } else {
      setErrorMsg('Failed to create workspace file.');
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setErrorMsg(null);
    setStatusNote(null);

    if (pendingDelete.target === 'laptop') {
      const res = await callLocalLaptopAgent(
        'delete_path',
        { path: pendingDelete.path },
        { approved: true }
      );
      if (!res.ok) {
        setErrorMsg(res.error || 'Desktop delete failed.');
        setPendingDelete(null);
        return;
      }
      onLogEvent('Desktop Item Deleted (Approved)', pendingDelete.path, 'approved');
      setStatusNote(`Deleted on PC: ${pendingDelete.path}`);
      if (selectedFile === pendingDelete.path) {
        setSelectedFile(null);
        setFileContent('');
      }
      setPendingDelete(null);
      void loadDirectory(currentPath, 'laptop');
      return;
    }

    const res = await fetch('/api/pc-agent/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', targetPath: pendingDelete.path }),
    });
    if (res.ok) {
      onLogEvent('File Deleted (Approved)', pendingDelete.path, 'approved');
      setStatusNote(`Deleted ${pendingDelete.path}`);
      if (selectedFile === pendingDelete.path) {
        setSelectedFile(null);
        setFileContent('');
      }
      setPendingDelete(null);
      void loadDirectory(currentPath, 'sandbox');
    } else {
      setErrorMsg('Failed to delete workspace item.');
      setPendingDelete(null);
    }
  };

  const handleCreateExcelReport = async () => {
    if (!settings.allowFileManager || settings.emergencyStopActive) {
      setErrorMsg('File Manager permission is disabled or Emergency Stop is active.');
      return;
    }
    const reportPath = `Documents/SENTEX_Sales_Report_${Date.now()}.csv`;
    const csv = [
      'Month,Department,Revenue_USD,Expenses_USD,Net_Profit_USD,Growth_Pct',
      'January,Enterprise AI,128400,44200,84200,14.2%',
      'February,Enterprise AI,141900,46800,95100,10.5%',
      'March,Enterprise AI,163500,49100,114400,15.2%',
      'Total,All Regions,433800,140100,293700,13.3%',
    ].join('\n');

    const desktopRes = await callLocalLaptopAgent(
      'write_file',
      { path: reportPath, content: csv },
      { approved: true }
    );
    await fetch('/api/pc-agent/file', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'write', targetPath: reportPath, content: csv }),
    }).catch(() => null);

    await onDispatchCommand(
      'Generate Excel Sales Report (.csv)',
      desktopRes.ok
        ? `Created ${reportPath} on local PC & workspace.`
        : `Created ${reportPath} in SENTEX Workspace.`,
      'file_manager',
      false
    );
    if (storageTarget === 'laptop' && desktopRes.ok) {
      void loadDirectory('Documents', 'laptop');
      setSelectedFileSource('laptop');
    } else {
      void loadDirectory('Documents', 'sandbox');
      setSelectedFileSource('sandbox');
    }
    setSelectedFile(reportPath);
    setFileContent(csv);
    setStatusNote(
      desktopRes.ok
        ? `Excel CSV saved directly to your PC: ${reportPath}`
        : `Excel CSV saved to SENTEX Workspace (${reportPath}).`
    );
  };

  const handleQuickLaptopAction = async (
    label: string,
    action: string,
    params: Record<string, unknown>
  ) => {
    setErrorMsg(null);
    setStatusNote(null);
    const res = await callLocalLaptopAgent(action, params, { approved: true });
    if (!res.ok) {
      setErrorMsg(res.error || 'This action requires the installed SENTEX Desktop Application.');
      return;
    }
    if (action === 'screenshot') {
      const b64 = res.data?.imageBase64;
      if (typeof b64 === 'string') {
        setLaptopScreenshot(`data:image/png;base64,${b64}`);
      }
    }
    setStatusNote(`${label} confirmed & executed on PC.`);
    onLogEvent('Desktop Control Action', `${label} (${action})`, 'executed');
  };

  const handleQueueShellCommand = async () => {
    const cmd = shellCommandInput.trim();
    if (!cmd) return;
    if (settings.emergencyStopActive) {
      setErrorMsg('Emergency Stop is active. Shell commands are halted.');
      return;
    }
    const conf: PendingLaptopConfirmation = {
      title: `Confirm Shell: ${cmd.slice(0, 50)}`,
      description: `Run shell command on local computer: ${cmd}`,
      actionType: 'pc_control',
      agentAction: 'run_shell',
      agentParams: { command: cmd },
    };
    setShellCommandInput('');
    if (onRequestSensitiveAction) {
      await onRequestSensitiveAction(conf);
      setStatusNote(
        `Shell command "${cmd}" queued for explicit confirmation. Click "Approve & Execute" above or in Task Activity.`
      );
    } else {
      await onDispatchCommand(conf.title, conf.description, 'pc_control', true);
      setStatusNote(`Shell command queued for approval: ${cmd}`);
    }
  };

  const parentPath = getParentDirectory(currentPath);
  const displayedScreenshot =
    laptopScreenshot ||
    (externalScreenshot
      ? externalScreenshot.startsWith('data:')
        ? externalScreenshot
        : `data:image/png;base64,${externalScreenshot}`
      : null);

  return (
    <div className="space-y-4">
      {/* Integrated Desktop Control */}
      <div className="sentex-panel-active rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Laptop className="w-5 h-5 text-emerald-600" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-semibold text-[#0F2D20]">
                  Integrated Desktop Control
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium ${
                    resolvedConnectionStatus === 'connected'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : resolvedConnectionStatus === 'reconnecting'
                        ? 'bg-teal-50 text-teal-800 border border-teal-300'
                        : 'bg-amber-50 text-amber-800 border border-amber-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      resolvedConnectionStatus === 'connected'
                        ? 'bg-emerald-500 animate-pulse'
                        : resolvedConnectionStatus === 'reconnecting'
                          ? 'bg-teal-500 animate-pulse'
                          : 'bg-amber-500'
                    }`}
                  />
                  {resolvedConnectionStatus === 'connected'
                    ? 'Connected'
                    : resolvedConnectionStatus === 'reconnecting'
                      ? 'Reconnecting'
                      : 'Offline'}
                </span>
              </div>
              <p className="text-xs text-[#4A6F5C]">
                {resolvedConnectionStatus === 'connected'
                  ? `Native Desktop Runtime · Host: ${agentStatus.hostname || 'PC'} · Free Disk: ${agentStatus.disk_free_gb ?? '—'} GB${agentStatus.version ? ` · v${agentStatus.version}` : ''}`
                  : 'Web Preview Sandbox active — full native Windows OS actions operate automatically inside the installed SENTEX Desktop App.'}
              </p>
              {resolvedConnectionStatus !== 'connected' && agentStatus.error && (
                <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                  {agentStatus.error}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {inDesktopApp && (
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] text-xs text-[#065F46] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoStartEnabled}
                  onChange={() => void handleToggleAutoStart()}
                  className="accent-emerald-600"
                />
                Launch on Startup
              </label>
            )}
            <button
              onClick={() => void refreshAgentStatus()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#065F46] transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingAgent ? 'animate-spin' : ''}`} />
              Check Runtime
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          <button
            onClick={() =>
              void handleQuickLaptopAction('Google Chrome', 'open_app', { name: 'chrome' })
            }
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#0F2D20] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Open Chrome</span>
          </button>
          <button
            onClick={() =>
              void handleQuickLaptopAction('File Explorer', 'open_app', { name: 'explorer' })
            }
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#0F2D20] transition-colors"
          >
            <Folder className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>File Explorer</span>
          </button>
          <button
            onClick={() =>
              void handleQuickLaptopAction('Capture Screenshot', 'screenshot', {})
            }
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#0F2D20] transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-teal-600 shrink-0" />
            <span>Screenshot</span>
          </button>
          <button
            onClick={() => handleSwitchTarget('laptop')}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#0F2D20] transition-colors"
          >
            <HardDrive className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>Browse PC</span>
          </button>
          <button
            onClick={async () => {
              setErrorMsg(null);
              setStatusNote(null);
              const targetPath = 'Documents/SENTEX_Test_File.txt';
              const wRes = await callLocalLaptopAgent(
                'write_file',
                {
                  path: targetPath,
                  content: 'Created directly on your computer by SENTEX AI.\n',
                },
                { approved: true }
              );
              if (!wRes.ok) {
                setErrorMsg(wRes.error || 'Requires installed SENTEX Desktop Application.');
                return;
              }
              const sRes = await callLocalLaptopAgent(
                'create_shortcut',
                {
                  targetPath,
                  shortcutName: 'SENTEX Test File',
                },
                { approved: true }
              );
              if (sRes.ok) {
                setStatusNote('Confirmed: File created in Documents & Desktop shortcut added.');
                onLogEvent('Desktop File + Shortcut', targetPath, 'executed');
              } else {
                setErrorMsg(`File created, but shortcut failed: ${sRes.error || 'unknown error'}`);
              }
            }}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-xs text-[#0F2D20] transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Test File + Shortcut</span>
          </button>
        </div>

        {/* Approval-gated Shell Command */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <div className="flex-1 flex items-center gap-2 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] px-3 py-1.5">
            <Terminal className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <input
              type="text"
              placeholder="Run desktop shell command (requires confirmation, e.g. hostname)..."
              value={shellCommandInput}
              onChange={(e) => setShellCommandInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQueueShellCommand();
                }
              }}
              className="flex-1 bg-transparent text-xs text-[#0F2D20] placeholder:text-[#648876] focus:outline-none"
            />
          </div>
          <button
            onClick={() => void handleQueueShellCommand()}
            disabled={!shellCommandInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 border border-amber-300 hover:bg-amber-200 text-xs font-medium text-amber-900 disabled:opacity-40 whitespace-nowrap"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Request Shell Run
          </button>
        </div>

        {displayedScreenshot && (
          <div className="rounded-xl overflow-hidden border border-[#BDE6CC] bg-white p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-emerald-700 px-1">
              <span>Live Desktop Screen Capture</span>
              <button
                onClick={() => setLaptopScreenshot(null)}
                className="text-[#4A6F5C] hover:text-[#0F2D20]"
              >
                Clear
              </button>
            </div>
            <img
              src={displayedScreenshot}
              alt="Desktop Screen Capture"
              className="w-full max-h-64 object-contain rounded-lg"
            />
          </div>
        )}
      </div>

      {/* PC Control Engine Quick Actions */}
      <div className="sentex-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Monitor className="w-5 h-5 text-emerald-600" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F2D20]">
                Computer Control Engine &amp; File Manager
              </h2>
              <p className="text-xs text-[#4A6F5C]">
                Full workspace &amp; native execution · Policy:{' '}
                <span className="text-emerald-700 font-medium capitalize">
                  {settings.pcControlLevel.replace(/_/g, ' ')}
                </span>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <button
            onClick={() => void handleCreateExcelReport()}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-left transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-[#0F2D20]">Create Excel Report</div>
              <div className="text-[11px] text-[#5A7F6C]">Generate CSV workbook</div>
            </div>
          </button>

          <button
            onClick={() =>
              void handleQuickLaptopAction('Google Search', 'open_url', {
                url: 'https://www.google.com',
              })
            }
            className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-left transition-colors"
          >
            <Globe className="w-4 h-4 text-emerald-600 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-[#0F2D20]">Open URL on Desktop</div>
              <div className="text-[11px] text-[#5A7F6C]">Test native URL open</div>
            </div>
          </button>

          <button
            onClick={() => {
              if (onRequestSensitiveAction) {
                void onRequestSensitiveAction({
                  title: 'System Identity Diagnostics (Shell)',
                  description: 'Run "whoami && hostname" on local computer.',
                  actionType: 'pc_control',
                  agentAction: 'run_shell',
                  agentParams: { command: 'whoami && hostname' },
                });
              } else {
                void onDispatchCommand(
                  'Terminal Diagnostics Run',
                  'whoami && hostname',
                  'pc_control',
                  true
                );
              }
            }}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-left transition-colors"
          >
            <Terminal className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-[#0F2D20]">Terminal Diagnostics</div>
              <div className="text-[11px] text-[#5A7F6C]">Approval gated shell</div>
            </div>
          </button>

          <button
            onClick={() => {
              if (onRequestSensitiveAction) {
                void onRequestSensitiveAction({
                  title: 'Desktop Shutdown Test (15s)',
                  description: 'Confirm running "shutdown /s /t 15" on your local computer.',
                  actionType: 'pc_control',
                  agentAction: 'run_shell',
                  agentParams: { command: 'shutdown /s /t 15' },
                });
              } else {
                void onDispatchCommand(
                  'PC Shutdown Request (Sensitive)',
                  'Scheduled system shutdown awaiting explicit user authorization',
                  'pc_control',
                  true
                );
              }
            }}
            className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F7FCF9] border border-red-200 hover:border-red-400 text-left transition-colors"
          >
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            <div>
              <div className="text-xs font-semibold text-[#0F2D20]">Sensitive Action Test</div>
              <div className="text-[11px] text-[#5A7F6C]">Requires confirmation</div>
            </div>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-red-50 border border-red-300 px-4 py-2.5 text-xs text-red-800">
          {errorMsg}
        </div>
      )}
      {statusNote && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-300 px-4 py-2.5 text-xs text-emerald-800">
          {statusNote}
        </div>
      )}

      {/* Workspace / Desktop File Explorer + Editor */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 sentex-panel rounded-2xl p-4 space-y-3">
          {/* Storage Target Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D7EFE0]">
            <div className="inline-flex rounded-lg bg-[#E9F8EF] p-0.5 border border-[#BDE6CC]">
              <button
                onClick={() => handleSwitchTarget('sandbox')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  storageTarget === 'sandbox'
                    ? 'bg-[#86EFAC] text-[#064E3B] font-semibold'
                    : 'text-[#375B49] hover:text-[#0F2D20]'
                }`}
              >
                SENTEX Workspace
              </button>
              <button
                onClick={() => handleSwitchTarget('laptop')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  storageTarget === 'laptop'
                    ? 'bg-[#86EFAC] text-[#064E3B] font-semibold'
                    : 'text-[#375B49] hover:text-[#0F2D20]'
                }`}
              >
                Local PC Filesystem
              </button>
            </div>

            {storageTarget === 'laptop' && (
              <div className="flex items-center gap-1">
                {['Desktop', 'Documents', 'Downloads'].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => void loadDirectory(preset, 'laptop')}
                    className="px-2 py-1 rounded bg-[#F7FCF9] border border-[#BDE6CC] hover:border-[#34D399] text-[10px] text-[#065F46]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs min-w-0">
              <button
                onClick={() => void loadDirectory(parentPath)}
                disabled={!currentPath}
                className="p-1.5 rounded bg-[#F7FCF9] border border-[#BDE6CC] text-[#375B49] disabled:opacity-40 shrink-0"
                title="Parent folder"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-tabular text-emerald-700 truncate max-w-[260px]">
                {storageTarget === 'laptop'
                  ? currentPath || 'User Home'
                  : `/${currentPath || 'sentex_workspace'}`}
              </span>
            </div>
            <button
              onClick={() => void loadDirectory(currentPath)}
              className="p-1.5 rounded bg-[#F7FCF9] border border-[#BDE6CC] text-[#375B49] hover:text-[#0F2D20] shrink-0"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Create Folder / File controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="New folder..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                className="flex-1 min-w-0 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-2.5 py-1.5 text-xs text-[#0F2D20]"
              />
              <button
                onClick={() => void handleCreateFolder()}
                className="px-2.5 py-1.5 rounded-lg bg-[#D1FAE5] border border-[#6EE7B7] text-[#065F46] hover:bg-[#86EFAC]"
                title="Create folder"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                placeholder="New file (e.g. notes.md)"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                className="flex-1 min-w-0 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] px-2.5 py-1.5 text-xs text-[#0F2D20]"
              />
              <button
                onClick={() => void handleCreateFile()}
                className="px-2.5 py-1.5 rounded-lg bg-[#86EFAC] text-[#064E3B] border border-[#6EE7B7] font-semibold hover:bg-[#4ADE80]"
                title="Create file"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Directory entries */}
          <div className="divide-y divide-[#D7EFE0] max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#4A6F5C]">
                {loading
                  ? 'Reading directory...'
                  : storageTarget === 'laptop' && !agentStatus.online
                    ? 'Native PC directory browsing is active inside the installed SENTEX Desktop App.'
                    : 'Directory is empty.'}
              </div>
            ) : (
              items.map((entry) => (
                <div
                  key={entry.path}
                  className="flex items-center justify-between py-2 px-2 hover:bg-[#E9F8EF] rounded-lg transition-colors"
                >
                  <button
                    onClick={() => void openFile(entry)}
                    className="flex items-center gap-2.5 text-left flex-1 min-w-0"
                  >
                    {entry.type === 'folder' ? (
                      <Folder className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <FileText className="w-4 h-4 text-[#5A7F6C] shrink-0" />
                    )}
                    <span className="text-xs text-[#0F2D20] truncate">{entry.name}</span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono-tabular text-[11px] text-[#5A7F6C]">
                      {entry.type === 'folder' ? 'DIR' : `${entry.size} B`}
                    </span>
                    <button
                      onClick={() =>
                        setPendingDelete({ path: entry.path, target: storageTarget })
                      }
                      className="p-1 rounded text-[#5A7F6C] hover:text-red-600"
                      title="Delete item (confirmation required)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* File Inspector / Editor */}
        <div className="xl:col-span-6 sentex-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-[#0F2D20] truncate">
              {selectedFile ? selectedFile : 'File Inspector & Editor'}
            </h3>
            {selectedFile && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const blob = new Blob([fileContent], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = selectedFile.split(/[\\/]/).pop() || 'file.txt';
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F7FCF9] border border-[#BDE6CC] text-xs text-[#065F46]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  onClick={() => void handleSaveFile()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#86EFAC] text-[#064E3B] border border-[#6EE7B7] text-xs font-semibold hover:bg-[#4ADE80]"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            )}
          </div>

          {selectedFile ? (
            <textarea
              value={fileContent}
              onChange={(e) => setFileContent(e.target.value)}
              rows={13}
              className="w-full flex-1 rounded-xl bg-[#F7FCF9] border border-[#BDE6CC] p-3 font-mono text-xs text-[#0F2D20] focus:outline-none focus:border-[#34D399] resize-none"
            />
          ) : (
            <div className="flex-1 min-h-[260px] flex items-center justify-center text-xs text-[#4A6F5C] text-center px-6">
              Select a file from SENTEX Workspace or switch to Local PC Filesystem inside the Desktop App to inspect and edit files.
            </div>
          )}
        </div>
      </div>

      {/* Sensitive Delete Confirmation Modal */}
      {pendingDelete && (
        <div className="fixed inset-0 z-50 bg-[#0F2D20]/35 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="sentex-panel-active rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-600">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="font-display text-base font-semibold text-[#0F2D20]">
                Confirm Sensitive File Deletion
              </h3>
            </div>
            <p className="text-xs text-[#375B49] leading-relaxed">
              SENTEX Security Policy requires explicit confirmation before deleting{' '}
              <span className="font-mono text-emerald-700 break-all">{pendingDelete.path}</span>{' '}
              {pendingDelete.target === 'laptop' ? 'on your Local Computer' : 'from SENTEX Workspace'}.
              Proceed?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setPendingDelete(null)}
                className="px-4 py-2 rounded-lg bg-[#E9F8EF] text-xs font-medium text-[#375B49] hover:bg-[#D1FAE5]"
              >
                Cancel
              </button>
              <button
                onClick={() => void confirmDelete()}
                className="px-4 py-2 rounded-lg bg-red-600 text-xs font-semibold text-white hover:bg-red-500"
              >
                Approve &amp; Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
