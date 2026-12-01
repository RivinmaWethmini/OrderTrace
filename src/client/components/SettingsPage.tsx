import { Check, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AppSettings, WorkspaceMode } from '../../shared/types.ts';
import { api } from '../api.ts';

interface SettingsPageProps {
  workspace: WorkspaceMode;
  settings: AppSettings;
  onSettingsUpdated: (settings: AppSettings) => void;
  onWorkspaceReset: () => Promise<void>;
}

export function SettingsPage({
  workspace,
  settings,
  onSettingsUpdated,
  onWorkspaceReset,
}: SettingsPageProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [confirmClearLive, setConfirmClearLive] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { settings: updated } = await api.updateSettings(form);
      onSettingsUpdated(updated);
      setSavedToast('Store settings saved.');
      window.setTimeout(() => setSavedToast(null), 2600);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (target: WorkspaceMode) => {
    await api.resetWorkspace(target);
    await onWorkspaceReset();
    setConfirmClearLive(false);
    setSavedToast(
      target === 'sample'
        ? 'Demo Store reset to fresh examples.'
        : 'My Store orders and products cleared.'
    );
    window.setTimeout(() => setSavedToast(null), 3000);
  };

  return (
    <div className="space-y-8 max-w-2xl">
      <div className="pb-5 border-b border-[#E7E2D8]">
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-[#1E2421]">
          Settings
        </h1>
        <p className="text-sm text-[#1E2421]/65 mt-1">
          Store defaults and workspace data.
        </p>
      </div>

      {savedToast && (
        <div className="bg-[#1B6B63] text-white rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 text-[#E7D3B4]" />
          <span>{savedToast}</span>
        </div>
      )}

      {/* Store Defaults */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-5"
      >
        <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
          Store Defaults
        </h2>

        <div className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold text-[#1E2421]/75 mb-1.5">
              Store Name
            </label>
            <input
              type="text"
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              className="w-full rounded-lg border border-[#E7E2D8] focus:border-[#1B6B63] focus:outline-none px-3.5 py-2.5 text-sm text-[#1E2421]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1E2421]/75 mb-1.5">
                Default Delivery Fee (LKR)
              </label>
              <input
                type="number"
                min={0}
                value={form.defaultDeliveryFeeLkr}
                onChange={(e) =>
                  setForm({ ...form, defaultDeliveryFeeLkr: Number(e.target.value) || 0 })
                }
                className="w-full rounded-lg border border-[#E7E2D8] focus:border-[#1B6B63] focus:outline-none px-3.5 py-2.5 text-sm font-mono tabular-nums text-[#1E2421]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1E2421]/75 mb-1.5">
                Default Reply Language
              </label>
              <select
                value={form.preferredClarificationLanguage}
                onChange={(e) =>
                  setForm({
                    ...form,
                    preferredClarificationLanguage: e.target
                      .value as AppSettings['preferredClarificationLanguage'],
                  })
                }
                className="w-full rounded-lg border border-[#E7E2D8] focus:border-[#1B6B63] focus:outline-none px-3.5 py-2.5 text-sm bg-white text-[#1E2421]"
              >
                <option value="singlish">Singlish</option>
                <option value="si">සිංහල (Sinhala)</option>
                <option value="en">English</option>
                <option value="ta">தமிழ் (Tamil)</option>
              </select>
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#1B6B63] hover:bg-[#14534D] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Workspace Data */}
      <div className="bg-white border border-[#E7E2D8] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-[#1E2421]">
            Workspace Data
          </h2>
          <p className="text-xs text-[#1E2421]/60 mt-1">
            Currently viewing{' '}
            <strong className="text-[#1E2421]">
              {workspace === 'sample' ? 'Demo Store' : 'My Store'}
            </strong>
            . Demo examples stay completely separate from your real store.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => handleReset('sample')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1E2421] bg-[#FAF8F4] hover:bg-[#F2EFE9] border border-[#E7E2D8] rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo Store
          </button>

          {!confirmClearLive ? (
            <button
              type="button"
              onClick={() => setConfirmClearLive(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#B91C1C] bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear My Store Data
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[#B91C1C]">Are you sure?</span>
              <button
                type="button"
                onClick={() => handleReset('live')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-red-800 rounded-lg cursor-pointer"
              >
                Yes, Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearLive(false)}
                className="px-3 py-1.5 text-xs font-medium text-[#1E2421]/70 hover:text-[#1E2421] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
