import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { api } from '../lib/api';
import { localName, type Named } from '../lib/options';
import { Button, Modal, useErrorText, useToast } from './ui';

/** `version` changes with the picture. */
export interface Photo { version: string; fromDevice: boolean }
interface Pictured extends Named { photo: Photo | null }

/** An image tag cannot carry the access token, so the picture is fetched and shown from memory. */
const usePhotoUrl = (e: Pictured) => {
  const path = `/employees/${e.id}/photo`;
  const { data } = useQuery({ queryKey: [path, e.photo?.version], queryFn: () => api.blob(path), enabled: !!e.photo, staleTime: Infinity, retry: false });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!data) return setUrl(undefined);
    const created = URL.createObjectURL(data);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [data]);
  return e.photo ? url : undefined;
};

/** The employee's picture, or the first letter of their name. The name always stands beside it, so it says nothing to a screen reader. */
export const Avatar = ({ employee, large }: { employee: Pictured; large?: boolean }) => {
  const url = usePhotoUrl(employee);
  return (
    <span className={large ? 'avatar avatar-large' : 'avatar'} aria-hidden="true">
      {url ? <img src={url} alt="" /> : localName(employee).trim().charAt(0)}
    </span>
  );
};

/** The profile picture. HR can replace it, remove it, or go back to the one on the fingerprint device. */
export const ProfilePhoto = ({ employee }: { employee: Pictured & { deviceUserId: string | null } }) => {
  const { t } = useTranslation();
  const canWrite = useAuth().can('employees.write');
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const path = `/employees/${employee.id}/photo`;
  const { photo } = employee;
  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await action();
      setOpen(false);
      toast(message);
      await client.invalidateQueries();
    } catch (e) {
      toast(errorText(e), 'bad');
    } finally {
      setBusy(false);
    }
  };
  const send = (file: File) => {
    const form = new FormData();
    form.set('file', file);
    return run(() => api.post(path, form), t('common.saved'));
  };
  if (!canWrite) return <Avatar employee={employee} large />;
  return (
    <>
      <button type="button" className="avatar-button" aria-label={t('photo.change')} title={t('photo.change')} onClick={() => setOpen(true)}>
        <Avatar employee={employee} large />
        <span className="avatar-edit"><Camera size={14} /></span>
      </button>
      {open && (
        <Modal title={t('photo.title')} onClose={() => setOpen(false)}>
          <div className="photo-dialog">
            <Avatar employee={employee} large />
            <p className="muted">{t(photo ? (photo.fromDevice ? 'photo.fromDevice' : 'photo.manual') : 'photo.none')}</p>
          </div>
          <div className="form-actions">
            <label className={`btn btn-primary file-button${busy ? ' disabled' : ''}`}>
              <Upload size={16} />{t('photo.upload')}
              <input type="file" className="sr-only" accept="image/jpeg,image/png" disabled={busy}
                onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void send(file); }} />
            </label>
            {employee.deviceUserId && !photo?.fromDevice && <Button disabled={busy} onClick={() => void run(() => api.post(`${path}/from-device`), t('photo.requested'))}><RotateCcw size={16} />{t('photo.useDevice')}</Button>}
            {photo && <Button disabled={busy} onClick={() => void run(() => api.delete(path), t('common.saved'))}><Trash2 size={16} />{t('photo.remove')}</Button>}
          </div>
        </Modal>
      )}
    </>
  );
};
