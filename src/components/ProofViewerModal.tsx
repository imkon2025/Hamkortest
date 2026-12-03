import { Download, ExternalLink, FileText, Loader2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { fetchProtectedBlob } from '../lib/api';
import { Modal } from './Primitives';

interface ProofViewerModalProps {
  open: boolean;
  onClose: () => void;
  proofUrl: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  title?: string;
}

export function ProofViewerModal({
  open,
  onClose,
  proofUrl,
  fileName,
  mimeType,
  title,
}: ProofViewerModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !proofUrl) {
      setBlobUrl(null);
      setError('');
      return;
    }

    let cancelled = false;
    let activeObjectUrl: string | null = null;
    setLoading(true);
    setError('');

    fetchProtectedBlob(proofUrl)
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.objectUrl);
          return;
        }
        activeObjectUrl = res.objectUrl;
        setBlobUrl(res.objectUrl);
        setResolvedMime(res.mimeType || mimeType || '');
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Не удалось загрузить квитанцию');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [open, proofUrl, mimeType]);

  const isPdf =
    resolvedMime.toLowerCase().includes('pdf') ||
    (fileName || '').toLowerCase().endsWith('.pdf') ||
    (proofUrl || '').toLowerCase().endsWith('.pdf');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title || fileName || 'Квитанция оплаты'}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {loading && (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Загрузка файла подтверждения...</span>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {!loading && !error && blobUrl && (
          <>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex items-center justify-center min-h-[260px]">
              {isPdf ? (
                <iframe
                  src={blobUrl}
                  title={fileName || 'Payment Proof PDF'}
                  className="w-full h-[60vh] border-0"
                />
              ) : (
                <img
                  src={blobUrl}
                  alt={fileName || 'Payment receipt'}
                  className="max-h-[65vh] w-auto object-contain"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <FileText className="w-3.5 h-3.5" />
                <span>{fileName || 'receipt'}</span>
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={blobUrl}
                  download={fileName || 'receipt'}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Скачать</span>
                </a>
                <a
                  href={blobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0943FF] text-white font-semibold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Открыть в новой вкладке</span>
                </a>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
