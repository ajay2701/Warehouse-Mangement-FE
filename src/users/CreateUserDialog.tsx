/** Create a user: username, role (chosen explicitly) and a first password. */
import { Alert, Button, Group, Modal, PasswordInput, Select, Stack, TextInput } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useState, type FormEvent } from "react";

import { ApiError } from "../api/client.ts";
import { useCreateUser } from "./useUsers.ts";
import {
  EMPTY_CREATE_FORM, placeCreateError, ROLE_OPTIONS, roleChoices, toCreateRequest, validateCreateForm,
  type CreateErrors, type CreateField, type CreateForm, type ManagedUser,
} from "./users.ts";

interface Props {
  opened: boolean;
  onClose: () => void;
  onCreated: (user: ManagedUser) => void;
}

export function CreateUserDialog({ opened, onClose, onCreated }: Props) {
  const narrow = useMediaQuery("(max-width: 36em)");
  return (
    <Modal opened={opened} onClose={onClose} title="Add user" fullScreen={narrow} size="md" closeButtonProps={{ "aria-label": "Close" }}>
      {opened && <CreateForm onCancel={onClose} onCreated={onCreated} />}
    </Modal>
  );
}

function CreateForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: Props["onCreated"] }) {
  const [form, setForm] = useState<CreateForm>(EMPTY_CREATE_FORM);
  const [errors, setErrors] = useState<CreateErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const create = useCreateUser();

  function set(field: CreateField, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const found = validateCreateForm(form);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;
    try {
      onCreated(await create.mutateAsync(toCreateRequest(form)));
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const placed = placeCreateError(error);
      setErrors(placed.fields);
      setFormError(placed.form);
    }
  }

  const help = ROLE_OPTIONS.find((r) => r.value === form.role)?.help;
  const busy = create.isPending;
  return (
    <form onSubmit={onSubmit} noValidate data-testid="create-user-form">
      <Stack>
        {formError && (
          <Alert color="red" role="alert" data-testid="create-user-error">
            {formError}
          </Alert>
        )}
        <TextInput
          label="Username"
          name="username"
          autoComplete="off"
          value={form.username}
          onChange={(e) => set("username", e.currentTarget.value)}
          error={errors.username}
          disabled={busy}
          withAsterisk
          autoFocus
        />
        <Select
          label="Role"
          name="role"
          placeholder="Choose a role"
          data={roleChoices()}
          value={form.role || null}
          onChange={(value) => set("role", value ?? "")}
          description={help ? `Can do: ${help}.` : undefined}
          error={errors.role}
          disabled={busy}
          withAsterisk
          allowDeselect={false}
          comboboxProps={{ withinPortal: true }}
        />
        {/* new-password: browsers offer to generate one and don't fill in the admin's own. */}
        <PasswordInput
          label="Password"
          name="password"
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => set("password", e.currentTarget.value)}
          error={errors.password}
          disabled={busy}
          withAsterisk
        />
        <PasswordInput
          label="Repeat password"
          name="repeat"
          autoComplete="new-password"
          value={form.repeat}
          onChange={(e) => set("repeat", e.currentTarget.value)}
          error={errors.repeat}
          disabled={busy}
          withAsterisk
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Add user
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
