import { app, desktopCapturer, safeStorage, shell } from 'electron';
import crypto from 'crypto';
import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { execFile, spawn } from 'child_process';

export type DesktopRuntimeConnectionStatus = 'connected' | 'reconnecting' | 'offline';

export interface DesktopRuntimeHealth {
  online: boolean;
  status: DesktopRuntimeConnectionStatus;
  paired: boolean;
  transport: 'electron-ipc';
  version: string;
  pid: number;
  platform: string;
  hostname: string;
  desktop: string;
  documents: string;
  downloads: string;
  cpu_percent: number;
  ram_percent: number;
  disk_free_gb: number;
  uptime_seconds: number;
  autoStartEnabled: boolean;
  lastConnectedAt: string;
  error?: string;
}

interface PersistedDesktopIdentity {
  pairingId: string;
  encryptedTokenHex?: string;
  fallbackToken?: string;
  pairedAt: string;
  autoStartEnabled: boolean;
}

const RUNTIME_VERSION = '3.0.0-native';
const STARTED_AT = Date.now();

const ALLOWED_QUICK_APPS: Record<string, { win?: string; mac?: string; linux?: string }> = {
  chrome: { win: 'chrome', mac: 'Google Chrome', linux: 'google-chrome' },
  msedge: { win: 'msedge', mac: 'Microsoft Edge', linux: 'microsoft-edge' },
  edge: { win: 'msedge', mac: 'Microsoft Edge', linux: 'microsoft-edge' },
  notepad: { win: 'notepad', mac: 'TextEdit', linux: 'gedit' },
  calc: { win: 'calc', mac: 'Calculator', linux: 'gnome-calculator' },
  calculator: { win: 'calc', mac: 'Calculator', linux: 'gnome-calculator' },
  code: { win: 'code', mac: 'Visual Studio Code', linux: 'code' },
  vscode: { win: 'code', mac: 'Visual Studio Code', linux: 'code' },
  explorer: { win: 'explorer', mac: 'Finder', linux: 'xdg-open' },
  cmd: { win: 'cmd', mac: 'Terminal', linux: 'x-terminal-emulator' },
  powershell: { win: 'powershell', mac: 'Terminal', linux: 'pwsh' },
  mspaint: { win: 'mspaint', mac: 'Preview', linux: 'gimp' },
  taskmgr: { win: 'taskmgr', mac: 'Activity Monitor', linux: 'gnome-system-monitor' },
  winword: { win: 'winword', mac: 'Microsoft Word', linux: 'libreoffice' },
  excel: { win: 'excel', mac: 'Microsoft Excel', linux: 'libreoffice' },
};

function getDataDir(): string {
  try {
    return app.getPath('userData');
  } catch {
    return path.join(os.homedir(), '.sentex-runtime');
  }
}

function getIdentityFilePath(): string {
  return path.join(getDataDir(), 'desktop-identity.json');
}

function getAuditLogPath(): string {
  return path.join(getDataDir(), 'security-audit.jsonl');
}

function writeAuditLog(action: string, status: 'allowed' | 'blocked' | 'executed' | 'error', detail: string) {
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    const entry = JSON.stringify({
      ts: new Date().toISOString(),
      action,
      status,
      detail: detail.slice(0, 300),
    });
    fs.appendFileSync(getAuditLogPath(), `${entry}\n`, { encoding: 'utf8', mode: 0o600 });
  } catch {
    // non-fatal audit write failure
  }
}

function resolveKnownFolder(name: 'desktop' | 'documents' | 'downloads' | 'home'): string {
  try {
    const p = app.getPath(name);
    if (name === 'desktop' && process.platform === 'win32') {
      const home = os.homedir();
      const oneDriveDesktop = path.join(home, 'OneDrive', 'Desktop');
      if (fs.existsSync(oneDriveDesktop) && (!fs.existsSync(p) || fs.readdirSync(p).length === 0)) {
        return oneDriveDesktop;
      }
    }
    if (p) return p;
  } catch {
    // fallback below
  }
  const home = os.homedir();
  if (name === 'home') return home;
  return path.join(home, name.charAt(0).toUpperCase() + name.slice(1));
}

function resolveUserPath(rawPath: string): string {
  const home = resolveKnownFolder('home');
  const clean = String(rawPath || '').trim();
  if (!clean) return home;

  if (clean.startsWith('~')) {
    return path.resolve(home, clean.slice(1).replace(/^[\\/]+/, ''));
  }
  if (path.isAbsolute(clean)) {
    return path.resolve(clean);
  }

  const normalized = clean.replace(/\\/g, '/').replace(/^\/+/, '');
  const lower = normalized.toLowerCase();

  if (lower === 'desktop' || lower.startsWith('desktop/')) {
    const rest = normalized.slice('desktop'.length).replace(/^\/+/, '');
    const desktop = resolveKnownFolder('desktop');
    return rest ? path.resolve(desktop, rest) : desktop;
  }
  if (lower === 'documents' || lower.startsWith('documents/')) {
    const rest = normalized.slice('documents'.length).replace(/^\/+/, '');
    const docs = resolveKnownFolder('documents');
    return rest ? path.resolve(docs, rest) : docs;
  }
  if (lower === 'downloads' || lower.startsWith('downloads/')) {
    const rest = normalized.slice('downloads'.length).replace(/^\/+/, '');
    const dl = resolveKnownFolder('downloads');
    return rest ? path.resolve(dl, rest) : dl;
  }

  return path.resolve(home, normalized);
}

function isProtectedSystemPath(targetPath: string): boolean {
  const norm = path.resolve(targetPath).toLowerCase().replace(/[\\/]+$/, '');
  const home = resolveKnownFolder('home').toLowerCase().replace(/[\\/]+$/, '');
  if (!norm || norm === home || norm === path.parse(norm).root.toLowerCase().replace(/[\\/]+$/, '')) {
    return true;
  }
  if (process.platform === 'win32') {
    const blocked = ['c:\\windows', 'c:\\program files', 'c:\\program files (x86)', 'c:\\users'];
    return blocked.some((b) => norm === b || norm.startsWith(b + '\\'));
  }
  const blockedUnix = ['/bin', '/boot', '/dev', '/etc', '/lib', '/proc', '/root', '/sbin', '/sys', '/usr', '/var'];
  return blockedUnix.some((b) => norm === b || norm.startsWith(b + '/'));
}

export class NativePcRuntime {
  private identity: PersistedDesktopIdentity | null = null;
  private prevCpus = os.cpus().map((c) => ({ ...c.times }));

  init(): DesktopRuntimeHealth {
    this.ensureIdentity();
    return this.getHealth();
  }

  private ensureIdentity(): PersistedDesktopIdentity {
    if (this.identity) return this.identity;
    const filePath = getIdentityFilePath();
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedDesktopIdentity;
      if (parsed && parsed.pairingId) {
        this.identity = parsed;
        return parsed;
      }
    } catch {
      // Create fresh secure local identity
    }

    const tokenPlain = crypto.randomBytes(32).toString('hex');
    let encryptedTokenHex: string | undefined;
    let fallbackToken: string | undefined;

    try {
      if (safeStorage.isEncryptionAvailable()) {
        encryptedTokenHex = safeStorage.encryptString(tokenPlain).toString('hex');
      } else {
        fallbackToken = tokenPlain;
      }
    } catch {
      fallbackToken = tokenPlain;
    }

    const created: PersistedDesktopIdentity = {
      pairingId: `sentex-win-${crypto.randomBytes(8).toString('hex')}`,
      ...(encryptedTokenHex ? { encryptedTokenHex } : {}),
      ...(fallbackToken ? { fallbackToken } : {}),
      pairedAt: new Date().toISOString(),
      autoStartEnabled: false,
    };

    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(created, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // continue in memory if write fails
    }

    this.identity = created;
    writeAuditLog('runtime_init', 'executed', 'Initialized integrated desktop identity');
    return created;
  }

  getAutoStart(): boolean {
    try {
      if (process.platform === 'win32' || process.platform === 'darwin') {
        const loginSettings = app.getLoginItemSettings();
        return Boolean(loginSettings.openAtLogin);
      }
    } catch {
      // ignore
    }
    return Boolean(this.ensureIdentity().autoStartEnabled);
  }

  setAutoStart(enabled: boolean): { ok: boolean; autoStartEnabled: boolean } {
    const id = this.ensureIdentity();
    id.autoStartEnabled = Boolean(enabled);
    try {
      fs.mkdirSync(path.dirname(getIdentityFilePath()), { recursive: true });
      fs.writeFileSync(getIdentityFilePath(), JSON.stringify(id, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // ignore
    }

    try {
      if (process.platform === 'win32' || process.platform === 'darwin') {
        app.setLoginItemSettings({
          openAtLogin: Boolean(enabled),
          args: enabled ? ['--sentex-background-launch'] : [],
        });
      }
    } catch {
      // ignore in unsupported environments
    }

    writeAuditLog('set_autostart', 'executed', `Auto-start=${String(enabled)}`);
    return { ok: true, autoStartEnabled: Boolean(enabled) };
  }

  getHealth(): DesktopRuntimeHealth {
    const id = this.ensureIdentity();
    const cpus = os.cpus();
    let idleDiff = 0;
    let totalDiff = 0;
    cpus.forEach((cpu, idx) => {
      const prev = this.prevCpus[idx] || cpu.times;
      const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
      const currTotal = cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
      idleDiff += Math.max(0, cpu.times.idle - prev.idle);
      totalDiff += Math.max(1, currTotal - prevTotal);
    });
    this.prevCpus = cpus.map((c) => ({ ...c.times }));
    const cpuPercent = Math.min(99, Math.max(2, Math.round((1 - idleDiff / Math.max(1, totalDiff)) * 100)));

    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const ramPercent = Math.round(((totalMem - freeMem) / Math.max(1, totalMem)) * 100);

    let diskFreeGb = 0;
    try {
      const home = resolveKnownFolder('home');
      const stat = fs.statfsSync(home);
      diskFreeGb = +((stat.bavail * stat.bsize) / 1024 ** 3).toFixed(2);
    } catch {
      diskFreeGb = 0;
    }

    return {
      online: true,
      status: 'connected',
      paired: Boolean(id.pairingId),
      transport: 'electron-ipc',
      version: RUNTIME_VERSION,
      pid: process.pid,
      platform: process.platform === 'win32' ? 'Windows' : os.platform(),
      hostname: os.hostname(),
      desktop: resolveKnownFolder('desktop'),
      documents: resolveKnownFolder('documents'),
      downloads: resolveKnownFolder('downloads'),
      cpu_percent: cpuPercent,
      ram_percent: ramPercent,
      disk_free_gb: diskFreeGb,
      uptime_seconds: Math.round((Date.now() - STARTED_AT) / 1000),
      autoStartEnabled: this.getAutoStart(),
      lastConnectedAt: new Date().toISOString(),
    };
  }

  async execute(
    action: string,
    params: Record<string, unknown> = {},
    approved = false
  ): Promise<{ ok: boolean; status: string; data?: Record<string, unknown>; error?: string }> {
    try {
      switch (action) {
        case 'open_url': {
          const url = String(params.url || '').trim();
          const parsed = new URL(url);
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new Error('Only HTTP/HTTPS URLs are permitted.');
          }
          await shell.openExternal(parsed.toString());
          writeAuditLog('open_url', 'executed', parsed.hostname);
          return { ok: true, status: 'executed', data: { status: 'executed', url: parsed.toString() } };
        }

        case 'open_app': {
          const rawApp = String(params.name || params.app || '').trim().toLowerCase();
          if (!rawApp) throw new Error('Application name is required.');
          if (/[&|;<>^`\n\r"'$()]/.test(rawApp)) {
            throw new Error('Invalid characters in application name.');
          }
          const entry = ALLOWED_QUICK_APPS[rawApp];
          if (!entry) {
            writeAuditLog('open_app', 'blocked', rawApp);
            throw new Error(
              `Application "${rawApp}" is not in the SENTEX quick-launch allowlist. Custom commands require explicit Run Command approval.`
            );
          }
          const appCmd =
            process.platform === 'win32'
              ? entry.win
              : process.platform === 'darwin'
                ? entry.mac
                : entry.linux;

          if (!appCmd) throw new Error(`Application "${rawApp}" is unavailable on this OS.`);

          if (process.platform === 'win32') {
            const child = spawn('cmd.exe', ['/c', 'start', '', appCmd], {
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
              shell: false,
            });
            child.unref();
          } else if (process.platform === 'darwin') {
            const child = spawn('open', ['-a', appCmd], { detached: true, stdio: 'ignore', shell: false });
            child.unref();
          } else {
            const child = spawn(appCmd, [], { detached: true, stdio: 'ignore', shell: false });
            child.unref();
          }
          writeAuditLog('open_app', 'executed', rawApp);
          return { ok: true, status: 'executed', data: { status: 'executed', app: rawApp } };
        }

        case 'mkdir': {
          const full = resolveUserPath(String(params.path || ''));
          if (isProtectedSystemPath(full)) throw new Error('Target directory is protected.');
          await fsp.mkdir(full, { recursive: true });
          writeAuditLog('mkdir', 'executed', path.basename(full));
          return { ok: true, status: 'executed', data: { status: 'executed', path: full } };
        }

        case 'write_file': {
          const full = resolveUserPath(String(params.path || ''));
          if (isProtectedSystemPath(full)) throw new Error('Target file path is protected.');
          await fsp.mkdir(path.dirname(full), { recursive: true });
          await fsp.writeFile(full, String(params.content ?? ''), 'utf8');
          writeAuditLog('write_file', 'executed', path.basename(full));
          return { ok: true, status: 'executed', data: { status: 'executed', path: full } };
        }

        case 'read_file': {
          const full = resolveUserPath(String(params.path || ''));
          const st = await fsp.stat(full);
          if (st.size > 2 * 1024 * 1024) throw new Error('File exceeds 2 MB safety preview limit.');
          const content = await fsp.readFile(full, 'utf8');
          writeAuditLog('read_file', 'executed', path.basename(full));
          return { ok: true, status: 'executed', data: { status: 'executed', path: full, content } };
        }

        case 'list_dir': {
          const rawDir = String(params.path || 'Desktop');
          const full = resolveUserPath(rawDir);
          const entries = await fsp.readdir(full, { withFileTypes: true });
          const items = await Promise.all(
            entries.slice(0, 300).map(async (e) => {
              const ep = path.join(full, e.name);
              let size = 0;
              try {
                if (e.isFile()) size = (await fsp.stat(ep)).size;
              } catch {
                size = 0;
              }
              return {
                name: e.name,
                path: ep,
                type: e.isDirectory() ? 'folder' : 'file',
                size,
              };
            })
          );
          items.sort((a, b) =>
            a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'folder' ? -1 : 1
          );
          return { ok: true, status: 'executed', data: { status: 'executed', path: full, items } };
        }

        case 'create_shortcut': {
          const targetRaw = String(params.targetPath || params.target || '').trim();
          if (!targetRaw) throw new Error('Target path is required for shortcut.');
          const targetAbs = resolveUserPath(targetRaw);
          const desktopDir = resolveKnownFolder('desktop');
          await fsp.mkdir(desktopDir, { recursive: true });
          const baseName = String(params.shortcutName || path.basename(targetAbs) || 'SENTEX_Shortcut')
            .replace(/[<>:"/\\|?*]/g, '')
            .trim() || 'SENTEX_Shortcut';

          if (process.platform === 'win32') {
            const lnkName = baseName.toLowerCase().endsWith('.lnk') ? baseName : `${baseName}.lnk`;
            const lnkPath = path.join(desktopDir, lnkName);
            const psScript =
              '$ws = New-Object -ComObject WScript.Shell; ' +
              '$s = $ws.CreateShortcut($env:SENTEX_LNK); ' +
              '$s.TargetPath = $env:SENTEX_TGT; ' +
              '$s.WorkingDirectory = Split-Path -Parent $env:SENTEX_TGT; ' +
              '$s.Save()';
            await new Promise<void>((resolve, reject) => {
              execFile(
                'powershell.exe',
                ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
                {
                  env: { ...process.env, SENTEX_LNK: lnkPath, SENTEX_TGT: targetAbs },
                  timeout: 12000,
                },
                (err, _stdout, stderr) => {
                  if (err) reject(new Error(stderr || err.message));
                  else resolve();
                }
              );
            });
            writeAuditLog('create_shortcut', 'executed', lnkName);
            return {
              ok: true,
              status: 'executed',
              data: { status: 'executed', shortcutPath: lnkPath, targetPath: targetAbs },
            };
          } else {
            const linkPath = path.join(desktopDir, baseName);
            try {
              await fsp.unlink(linkPath);
            } catch {
              // ignore if missing
            }
            await fsp.symlink(targetAbs, linkPath);
            writeAuditLog('create_shortcut', 'executed', baseName);
            return {
              ok: true,
              status: 'executed',
              data: { status: 'executed', shortcutPath: linkPath, targetPath: targetAbs },
            };
          }
        }

        case 'organize_desktop': {
          const desktopDir = resolveKnownFolder('desktop');
          const categories: Record<string, Set<string>> = {
            Documents: new Set(['.pdf', '.doc', '.docx', '.txt', '.md', '.csv', '.xlsx', '.xls', '.pptx', '.ppt']),
            Images: new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp']),
            Archives: new Set(['.zip', '.rar', '.7z', '.tar', '.gz']),
            Installers: new Set(['.exe', '.msi']),
          };
          let moved = 0;
          const entries = await fsp.readdir(desktopDir, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.isFile()) continue;
            const ext = path.extname(entry.name).toLowerCase();
            if (ext === '.lnk' || ext === '.url' || ext === '.ini') continue;
            for (const [folder, exts] of Object.entries(categories)) {
              if (exts.has(ext)) {
                const destDir = path.join(desktopDir, folder);
                await fsp.mkdir(destDir, { recursive: true });
                const dest = path.join(destDir, entry.name);
                if (!fs.existsSync(dest)) {
                  await fsp.rename(path.join(desktopDir, entry.name), dest);
                  moved += 1;
                }
                break;
              }
            }
          }
          writeAuditLog('organize_desktop', 'executed', `Moved ${moved} files`);
          return {
            ok: true,
            status: 'executed',
            data: { status: 'executed', moved, desktop: desktopDir },
          };
        }

        case 'screenshot': {
          const sources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1920, height: 1080 },
          });
          if (!sources.length) {
            throw new Error('No active display screen source found.');
          }
          const pngBuf = sources[0].thumbnail.toPNG();
          if (!pngBuf || pngBuf.length === 0) {
            throw new Error('Screen capture returned an empty image buffer.');
          }
          writeAuditLog('screenshot', 'executed', `${pngBuf.length} bytes`);
          return {
            ok: true,
            status: 'executed',
            data: { status: 'executed', imageBase64: pngBuf.toString('base64') },
          };
        }

        case 'delete_path': {
          if (!approved) {
            writeAuditLog('delete_path', 'blocked', 'Missing explicit confirmation');
            throw new Error('Explicit user confirmation required before deleting.');
          }
          const full = resolveUserPath(String(params.path || ''));
          if (isProtectedSystemPath(full)) {
            writeAuditLog('delete_path', 'blocked', 'Protected system path');
            throw new Error('Deleting protected OS or home root paths is forbidden.');
          }
          await fsp.rm(full, { recursive: true, force: false });
          writeAuditLog('delete_path', 'executed', path.basename(full));
          return { ok: true, status: 'executed', data: { status: 'executed', deleted: full } };
        }

        case 'run_shell': {
          if (!approved) {
            writeAuditLog('run_shell', 'blocked', 'Missing explicit confirmation');
            throw new Error('Explicit user confirmation required before shell execution.');
          }
          const cmd = String(params.command || '').trim();
          if (!cmd) throw new Error('Command string is required.');
          if (/format\s+[a-z]:|rm\s+-rf\s+\/\s*$|mkfs/i.test(cmd)) {
            writeAuditLog('run_shell', 'blocked', 'Destructive disk command blocked');
            throw new Error('Catastrophic disk-wipe commands are blocked by SENTEX safety policy.');
          }

          const result = await new Promise<{ returncode: number; stdout: string; stderr: string }>(
            (resolve, reject) => {
              const bin = process.platform === 'win32' ? 'cmd.exe' : '/bin/sh';
              const args = process.platform === 'win32' ? ['/d', '/s', '/c', cmd] : ['-c', cmd];
              execFile(bin, args, { timeout: 20000, maxBuffer: 512 * 1024 }, (err, stdout, stderr) => {
                if (err && typeof (err as NodeJS.ErrnoException).code === 'string' && !('status' in err)) {
                  reject(err);
                  return;
                }
                const exitCode =
                  typeof (err as { code?: number })?.code === 'number'
                    ? ((err as { code?: number }).code ?? 1)
                    : 0;
                resolve({
                  returncode: exitCode,
                  stdout: (stdout || '').slice(0, 4000),
                  stderr: (stderr || '').slice(0, 2000),
                });
              });
            }
          );
          writeAuditLog('run_shell', 'executed', `exit=${result.returncode}`);
          return { ok: true, status: 'executed', data: { status: 'executed', ...result } };
        }

        default:
          throw new Error(`Action "${action}" is not supported by the native desktop runtime.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Desktop runtime action failed.';
      writeAuditLog(action, 'error', msg);
      return { ok: false, status: 'error', error: msg };
    }
  }
}
