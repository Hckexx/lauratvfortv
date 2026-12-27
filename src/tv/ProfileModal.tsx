import React from 'react';
import { Focusable } from './focus';
import { useBackHandler } from './nav';
import { hideNativeKeyboard, openInputKeyboard } from './native-input';
import {
  DEFAULT_PROFILE_ID,
  PROFILE_COLORS,
  useProfiles,
} from '../features/profile/profiles';
import { ProfileMedallion } from './LaunchSplash';

export function ProfileModal({
  open,
  onClose,
  onSwitched,
}: {
  open: boolean;
  onClose: () => void;
  onSwitched: () => void;
}) {
  const { profiles, activeId, canAdd, switchProfile, createProfile, deleteProfile } = useProfiles();
  const [adding, setAdding] = React.useState(false);
  const [name, setName] = React.useState('');
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (!adding) {
      if (open) hideNativeKeyboard();
      return;
    }
    nameInputRef.current?.focus({ preventScroll: true });
    const t = window.setTimeout(() => {
      if (nameInputRef.current) openInputKeyboard(nameInputRef.current);
    }, 300);
    return () => window.clearTimeout(t);
  }, [adding, open]);
  const [color, setColor] = React.useState<string>(PROFILE_COLORS[1]);
  const [confirmDelete, setConfirmDelete] = React.useState<string | null>(null);

  useBackHandler(() => {
    if (!open) return false;
    if (adding) {
      setAdding(false);
      return true;
    }
    onClose();
    return true;
  }, true);

  React.useEffect(() => {
    if (!open) {
      setAdding(false);
      setName('');
      setConfirmDelete(null);
    }
  }, [open]);

  if (!open) return null;

  const pick = (id: string) => {
    switchProfile(id);
    onSwitched();
    onClose();
  };

  const add = () => {
    const created = createProfile(name, color);
    if (!created) return;
    setName('');
    setAdding(false);
    onSwitched();
    onClose();
  };

  const remove = (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    deleteProfile(id);
    setConfirmDelete(null);
    onSwitched();
  };

  return (
    <div
      data-focus-trap="true"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/82 flex items-center justify-center p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] rounded-2xl bg-[var(--lt-bg-surface)] ring-1 ring-white/14 p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-white text-[20px] font-bold tracking-tight">
              Who’s watching?
            </h2>
            <p className="text-[#8b92a1] text-[12px] mt-0.5">
              Each profile keeps its own Continue Watching and My List on this TV.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile switcher"
            className="w-8 h-8 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white text-sm flex items-center justify-center shrink-0 cursor-pointer"
          >
            ×
          </button>
        </div>

        {adding ? (
          <div className="space-y-4">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8b92a1] mb-1.5">
                Profile name
              </label>
              <input
                ref={nameInputRef}
                type="text"
                autoFocus
                autoComplete="off"
                enterKeyHint="done"
                data-focusable="true"
                data-row-id="prof-name"
                data-zone="modal"
                maxLength={18}
                value={name}
                placeholder="Kids, Alex, Mom… (press OK to type)"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setAdding(false);
                  if (e.key === 'Enter' && e.isTrusted && name.trim()) add();
                }}
                className="w-full h-10 px-4 rounded-xl bg-white/[0.07] text-white text-[13.5px] ring-1 ring-white/12 focus:ring-2 focus:ring-[var(--lt-accent)] focus:bg-white/[0.12] outline-none"
              />
            </div>

            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[#8b92a1] mb-2">
                Avatar color
              </span>
              <div className="flex items-center gap-2.5">
                {PROFILE_COLORS.map((hex) => (
                  <Focusable
                    key={hex}
                    zone="modal"
                    rowId="prof-colors"
                    onPress={() => setColor(hex)}
                    grow={1.12}
                    className={`w-8 h-8 rounded-full ${color === hex ? 'ring-2 ring-white' : 'opacity-75'}`}
                    focusedClassName="!ring-2 !ring-white !opacity-100"
                  >
                    <span className="block w-full h-full rounded-full" style={{ backgroundColor: hex }} />
                  </Focusable>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <Focusable
                zone="modal"
                rowId="prof-add-act"
                onPress={add}
                grow={1.03}
                className="h-9 px-5 rounded-full bg-[var(--lt-accent)] text-[#08090d] text-[12.5px] font-semibold flex items-center"
                focusedClassName="!ring-2 !ring-white"
              >
                Create profile
              </Focusable>
              <Focusable
                zone="modal"
                rowId="prof-add-act"
                onPress={() => setAdding(false)}
                grow={1.03}
                className="h-9 px-4 rounded-full bg-white/[0.08] text-[#e5e7eb] text-[12.5px] font-medium flex items-center"
                focusedClassName="!ring-2 !ring-white !bg-white/[0.16]"
              >
                Cancel
              </Focusable>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {profiles.map((p) => {
              const isActive = p.id === activeId;
              const isDefault = p.id === DEFAULT_PROFILE_ID;
              return (
                <div key={p.id} className="relative group">
                  <Focusable
                    zone="modal"
                    rowId="prof-grid"
                    preferred={isActive}
                    onPress={() => pick(p.id)}
                    grow={1.04}
                    className={`w-full py-4 px-3 rounded-xl flex flex-col items-center gap-2 transition-colors ${
                      isActive
                        ? 'bg-white/[0.09] ring-1 ring-[var(--lt-accent-border)]'
                        : 'bg-white/[0.04] ring-1 ring-white/[0.07]'
                    }`}
                    focusedClassName="!ring-2 !ring-white !bg-white/[0.14]"
                  >
                    {(f) => (
                      <>
                        <ProfileMedallion
                          initial={p.name.slice(0, 1).toUpperCase()}
                          color={p.color}
                          size="md"
                          focused={f}
                          active={isActive}
                        />
                        <span className="text-white text-[13px] font-semibold truncate max-w-full">
                          {p.name}
                        </span>
                        <span className="text-[10.5px] text-[#8b92a1]">
                          {isActive ? 'Active' : isDefault ? 'Synced' : 'Local'}
                        </span>
                      </>
                    )}
                  </Focusable>

                  {!isDefault ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(p.id);
                      }}
                      title={confirmDelete === p.id ? 'Click again to delete' : `Delete ${p.name}`}
                      className={`absolute top-1.5 right-1.5 h-6 px-1.5 rounded-full text-[10.5px] font-semibold transition-opacity cursor-pointer ${
                        confirmDelete === p.id
                          ? 'bg-[#ef4444] text-white opacity-100'
                          : 'bg-black/70 text-[#d1d5db] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[#ef4444] hover:text-white'
                      }`}
                    >
                      {confirmDelete === p.id ? 'Delete?' : '×'}
                    </button>
                  ) : null}
                </div>
              );
            })}

            {canAdd ? (
              <Focusable
                zone="modal"
                rowId="prof-grid"
                onPress={() => {
                  setColor(PROFILE_COLORS[profiles.length % PROFILE_COLORS.length]);
                  setAdding(true);
                }}
                grow={1.04}
                className="w-full py-4 px-3 rounded-xl bg-white/[0.03] ring-1 ring-dashed ring-white/20 flex flex-col items-center justify-center gap-2 text-[#c8cdd6]"
                focusedClassName="!ring-2 !ring-white !bg-white/[0.1] !text-white"
              >
                <div className="w-12 h-12 rounded-full bg-white/[0.08] flex items-center justify-center text-[22px] font-light">
                  +
                </div>
                <span className="text-[12.5px] font-medium">Add profile</span>
                <span className="text-[10.5px] text-[#6b7280]">Family</span>
              </Focusable>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
