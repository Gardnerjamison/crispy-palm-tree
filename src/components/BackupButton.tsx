import { useRef, useState } from 'react';
import { useWarehouse } from '../context/WarehouseContext';
import type { Unit, WarehouseLayout } from '../types';

const BACKUP_APP_ID = 'warehouse-manager';
const BACKUP_VERSION = 1;
const LAST_BACKUP_KEY = 'warehouse-last-backup';

interface BackupFile {
  app: string;
  version: number;
  exportedAt: string;
  units: Unit[];
  layout: WarehouseLayout;
}

function isValidUnit(u: any): u is Unit {
  return (
    u && typeof u === 'object' &&
    typeof u.id === 'string' &&
    typeof u.serialNumber === 'string' &&
    typeof u.brand === 'string' &&
    typeof u.model === 'string' &&
    typeof u.status === 'string' &&
    u.location && typeof u.location === 'object' &&
    typeof u.location.zone === 'string'
  );
}

function parseBackup(text: string): BackupFile {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a valid backup (could not read it).');
  }
  if (!data || data.app !== BACKUP_APP_ID) {
    throw new Error('That file is not a Warehouse Manager backup.');
  }
  if (typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new Error('This backup was made by a newer version of the app. Please update first.');
  }
  if (!Array.isArray(data.units) || !data.units.every(isValidUnit)) {
    throw new Error('The backup file is damaged: unit data is missing or malformed.');
  }
  if (!data.layout || !Array.isArray(data.layout.zones)) {
    throw new Error('The backup file is damaged: warehouse layout is missing.');
  }
  const now = new Date().toISOString();
  return {
    ...data,
    units: data.units.map((u: Unit) => ({
      ...u,
      createdDate: u.createdDate || now,
      updatedDate: u.updatedDate || now,
    })),
  };
}

function getLastBackup(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

function describeLastBackup(iso: string | null): string {
  if (!iso) return 'Never backed up';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
  if (days <= 0) return 'Last backup: today';
  if (days === 1) return 'Last backup: yesterday';
  return `Last backup: ${days} days ago`;
}

export function BackupButton() {
  const { units, layout, restoreData } = useWarehouse();
  const [showMenu, setShowMenu] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(getLastBackup);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownload = () => {
    setShowMenu(false);
    const backup: BackupFile = {
      app: BACKUP_APP_ID,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      units,
      layout,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `warehouse-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    const now = new Date().toISOString();
    try {
      localStorage.setItem(LAST_BACKUP_KEY, now);
    } catch {
      // Storage full; the backup file itself still downloaded
    }
    setLastBackup(now);
  };

  const handleRestoreClick = () => {
    setShowMenu(false);
    fileInputRef.current?.click();
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow choosing the same file again later
    if (!file) return;

    try {
      const backup = parseBackup(await file.text());
      const confirmed = window.confirm(
        `Restore backup from ${new Date(backup.exportedAt).toLocaleString()}?\n\n` +
        `It contains ${backup.units.length} unit(s) and ${backup.layout.zones.length} zone(s).\n\n` +
        `This REPLACES everything currently in the app (${units.length} unit(s)). ` +
        `Download a backup of the current data first if you might need it.`
      );
      if (!confirmed) return;
      restoreData(backup.units, backup.layout);
      alert(`Restored ${backup.units.length} unit(s).`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Could not restore that backup.');
    }
  };

  const menuItemStyle = {
    fontFamily: 'Tahoma, sans-serif',
    fontSize: '13px',
  };

  return (
    <div className="relative">
      <button
        onClick={() => setShowMenu(!showMenu)}
        className="text-white font-bold py-2 px-4 rounded transition-all text-sm"
        title={describeLastBackup(lastBackup)}
        style={{
          background: 'linear-gradient(to bottom, #87ceeb 0%, #4169e1 50%, #1e90ff 100%)',
          border: '2px solid #1e90ff',
          borderTopColor: '#b0d4ff',
          borderLeftColor: '#b0d4ff',
          textShadow: '1px 1px 1px rgba(0,0,0,0.3)',
          fontFamily: 'Tahoma, sans-serif'
        }}
      >
        Backup ▼
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleFileChosen}
        className="hidden"
      />

      {showMenu && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setShowMenu(false)} />
          <div
            className="absolute right-0 mt-1 rounded shadow-lg z-20"
            style={{
              background: '#ece9d8',
              border: '2px solid #7f9db9',
              borderTopColor: '#003c74',
              borderLeftColor: '#003c74',
              minWidth: '220px'
            }}
          >
            <div
              className="px-4 py-2 text-xs"
              style={{ ...menuItemStyle, fontSize: '11px', color: '#666', borderBottom: '1px solid #7f9db9' }}
            >
              {describeLastBackup(lastBackup)}
            </div>
            <button
              onClick={handleDownload}
              className="w-full text-left px-4 py-2 hover:bg-blue-100 transition-colors"
              style={{ ...menuItemStyle, borderBottom: '1px solid #7f9db9' }}
            >
              Download Backup
            </button>
            <button
              onClick={handleRestoreClick}
              className="w-full text-left px-4 py-2 hover:bg-blue-100 transition-colors"
              style={menuItemStyle}
            >
              Restore from Backup...
            </button>
          </div>
        </>
      )}
    </div>
  );
}
