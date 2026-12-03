import { CheckSquare, Send, Square, Users } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import type { Group } from '../types/platform';
import { Modal } from './Primitives';

interface PublishTestModalProps {
  open: boolean;
  onClose: () => void;
  testTitle: string;
  groups: Group[];
  initialGroupIds?: string[];
  busy?: boolean;
  confirmLabel?: string;
  onConfirmPublish: (groupIds: string[]) => Promise<void> | void;
}

export function PublishTestModal({
  open,
  onClose,
  testTitle,
  groups,
  initialGroupIds = [],
  busy = false,
  confirmLabel,
  onConfirmPublish,
}: PublishTestModalProps) {
  const { dict } = useApp();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      const validSet = new Set(groups.map((g) => g.id));
      const initialUnique = Array.from(new Set(initialGroupIds)).filter((id) => validSet.has(id));
      setSelectedIds(initialUnique);
      setError('');
    }
  }, [open, initialGroupIds, groups]);

  const toggleGroup = (groupId: string) => {
    setError('');
    setSelectedIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
    );
  };

  const selectAll = () => {
    setError('');
    setSelectedIds(groups.map((g) => g.id));
  };

  const deselectAll = () => {
    setSelectedIds([]);
  };

  const handleConfirm = async () => {
    const uniqueIds = Array.from(new Set(selectedIds));
    if (uniqueIds.length === 0) {
      setError(dict.common.selectAtLeastOneGroup);
      return;
    }
    setError('');
    await onConfirmPublish(uniqueIds);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={dict.common.publishModalTitle}
      maxWidth="max-w-lg"
    >
      <div className="space-y-4 text-sm">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
          <p className="font-semibold text-slate-900 dark:text-white truncate">{testTitle || '—'}</p>
          <p className="text-xs text-slate-500 mt-0.5">{dict.common.publishModalSub}</p>
        </div>

        {groups.length === 0 ? (
          <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
            {dict.common.createGroupFirst}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {dict.menu.groups}: <span className="font-mono text-[#0943FF]">{selectedIds.length} / {groups.length}</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <CheckSquare className="w-3.5 h-3.5 text-[#0943FF]" />
                  <span>{dict.common.selectAll}</span>
                </button>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Square className="w-3.5 h-3.5 text-slate-500" />
                  <span>{dict.common.deselectAll}</span>
                </button>
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {groups.map((g) => {
                const checked = selectedIds.includes(g.id);
                return (
                  <label
                    key={g.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                      checked
                        ? 'bg-blue-50/60 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGroup(g.id)}
                        className="rounded border-slate-300 text-[#0943FF] focus:ring-[#0943FF]"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-white truncate">{g.name}</p>
                        {g.academicYear && (
                          <p className="text-[11px] font-mono text-slate-500">{g.academicYear}</p>
                        )}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 shrink-0">
                      <Users className="w-3.5 h-3.5" />
                      {g.studentIds.length}
                    </span>
                  </label>
                );
              })}
            </div>
          </>
        )}

        {(error || (groups.length > 0 && selectedIds.length === 0)) && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error || dict.common.selectAtLeastOneGroup}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
          >
            {dict.common.cancel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0943FF] hover:bg-[#0736D6] disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{confirmLabel || dict.common.publish}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
