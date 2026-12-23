'use client';
import { type FormEvent, useEffect, useRef } from 'react';
import { api, formValues } from '@/lib/api';
import { LANGS, REASONS } from '@/lib/labels';
import { useAction } from '@/lib/useAction';

export function TestNdrDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (awb: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = formValues(event.currentTarget);
    void run(async () => onCreated((await api<{ awb: string }>('POST', '/ops/sandbox-ndr', values)).awb));
  };
  const options = (labels: Record<string, string>) => Object.entries(labels).map(([id, text]) => <option key={id} value={id}>{text}</option>);
  return (
    <dialog ref={dialog} id="ndr-dialog" onClose={onClose}>
      <form onSubmit={submit}>
        <h2>New test NDR</h2>
        <p>Creates a failed delivery in the TMS sandbox and starts its chat.</p>
        <label>Failure reason <select name="reason_code">{options(REASONS)}</select></label>
        <label>Customer language <select name="language">{options(LANGS)}</select></label>
        <label>Customer name <input name="customer_name" defaultValue="Meera Iyer" maxLength={60} required /></label>
        <p className="error" role="alert">{error}</p>
        <div className="buttons">
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary" type="submit" disabled={busy}>Create test NDR</button>
        </div>
      </form>
    </dialog>
  );
}
