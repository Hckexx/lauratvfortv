import React from 'react';
import { Button } from './components';
import { useBackHandler } from './nav';
import { markInboxRead, useInbox } from '../features/inbox/inbox-store';

export function InboxModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { items, readIds, isLoading, refetch } = useInbox();

  React.useEffect(() => {
    if (open && items.length > 0) {
      void markInboxRead(items.map((a) => a.id));
    }
  }, [open, items]);

  useBackHandler(() => {
    if (!open) return false;
    onClose();
    return true;
  });

  if (!open) return null;

  return (
    <div
      data-focus-trap="true"
      className="fixed inset-0 z-[90] bg-black/80 flex items-center justify-center p-10"
    >
      <div className="w-full max-w-[680px] max-h-[80vh] rounded-xl bg-[var(--lt-bg-surface)] ring-1 ring-white/12 p-7 flex flex-col shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-white text-[24px] font-bold">Announcements</h2>
          <div className="flex items-center">
            <Button small rowId="inbox-head" label="Refresh" onPress={() => void refetch()} />
            <Button small primary preferred rowId="inbox-head" label="Close" onPress={onClose} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto no-scrollbar divide-y divide-white/8">
          {isLoading ? (
            <div className="py-10 text-center text-[#9ca3af] text-[14px]">Checking announcements…</div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-[#9ca3af] text-[15px]">
              No active announcements right now. You’re all caught up.
            </div>
          ) : (
            items.map((a) => {
              const unread = !readIds.has(a.id);
              return (
                <div key={a.id} className="py-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="font-semibold text-white text-[16px]">{a.title}</div>
                    <span className="text-[12px] text-[#9ca3af] tabular-nums shrink-0">
                      {unread ? 'New · ' : ''}
                      {new Date(a.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-[#d1d5db] text-[14px] leading-relaxed mt-1.5 whitespace-pre-line">
                    {a.message}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
