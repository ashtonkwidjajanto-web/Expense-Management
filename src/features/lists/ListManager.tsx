import { useState, type FormEvent } from 'react';
import { addListItem, updateListItem } from '@/data/lists';
import { errorMessage } from '@/lib/errors';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Field, Input } from '@/components/ui/Field';
import { Panel, Section } from '@/components/ui/Page';
import { Badge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import type { ListItem, ListName } from '@/types';
import { useLists } from './useLists';

/** Admin: add, rename and turn entries on or off. Entries are never deleted, so history stays intact. */
export function ListManager({ list, title, singular, example }: { list: ListName; title: string; singular: string; example: string }) {
  const lists = useLists();
  const toast = useToast();
  const [editing, setEditing] = useState<ListItem | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const items = lists[list];

  /** Usually the name itself, unless an older entry (since renamed) already has it. */
  function newCode(name: string): string {
    const taken = new Set(items.map((i) => i.code));
    let code = name;
    for (let n = 2; taken.has(code); n++) code = `${name.slice(0, 50)} (${n})`;
    return code;
  }

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await action();
      await lists.reload();
      toast.success(done);
      setEditing(null);
    } catch (err) {
      const duplicate = (err as { code?: string }).code === '23505';
      toast.error(duplicate ? `There’s already a ${singular} with that name.` : errorMessage(err, 'The change could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title={title} action={<Button size="sm" onClick={() => setEditing('new')}>Add {singular}</Button>}>
      <Panel>
        <ul className="divide-y divide-line/70">
          {items.map((item) => (
            <li key={item.code} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${item.active ? 'text-ink' : 'text-ink-faint'}`}>{item.name}</span>
                {item.description && <span className="text-xs text-ink-soft">{item.description}</span>}
              </span>
              {!item.active && <Badge tone="neutral">Off</Badge>}
              <Button size="sm" variant="ghost" aria-label={`Edit ${item.name}`} onClick={() => setEditing(item)} disabled={busy}>
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Turn ${item.active ? 'off' : 'on'} ${item.name}`}
                onClick={() => run(() => updateListItem(list, item.code, { active: !item.active }), `${item.name} turned ${item.active ? 'off' : 'on'}`)}
                disabled={busy}
              >
                {item.active ? 'Turn off' : 'Turn on'}
              </Button>
            </li>
          ))}
        </ul>
      </Panel>
      {editing && (
        <EditDialog
          item={editing === 'new' ? null : editing}
          singular={singular}
          example={example}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={(values) =>
            run(
              () => (editing === 'new' ? addListItem(list, { code: newCode(values.name), ...values }) : updateListItem(list, editing.code, values)),
              editing === 'new' ? `${values.name} added` : 'Changes saved',
            )
          }
        />
      )}
    </Section>
  );
}

function EditDialog({
  item, singular, example, busy, onClose, onSave,
}: {
  item: ListItem | null;
  singular: string;
  example: string;
  busy: boolean;
  onClose: () => void;
  onSave: (values: { name: string; description: string }) => void;
}) {
  const [name, setName] = useState(item?.name ?? '');
  const [description, setDescription] = useState(item?.description ?? '');

  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) onSave({ name: name.trim(), description: description.trim() });
  }

  return (
    <Dialog
      open
      title={item ? `Edit ${singular}` : `Add ${singular}`}
      onClose={busy ? () => undefined : onClose}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" form="list-item" variant="primary" loading={busy} disabled={!name.trim()}>Save</Button>
        </>
      }
    >
      <form id="list-item" onSubmit={submit} className="space-y-4">
        <Field label="Name" hint={item ? 'The new name also appears on existing expenses.' : undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} value={name} maxLength={60} placeholder={example} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Description (optional)" hint="Helps people choose the right one.">
          {(id, d) => <Input id={id} aria-describedby={d} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
      </form>
    </Dialog>
  );
}
