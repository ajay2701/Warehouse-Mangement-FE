/**
 * Set a user's password. The API logs that user out on every device, so they
 * log in again with the new one. For your own account the current password
 * is needed as well (so a stolen session alone can't take the account), and
 * this browser is logged out too.
 */
import { Alert, Button, Group, Modal, PasswordInput, Stack, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { useState, type FormEvent } from "react";

import { ApiError } from "../api/client.ts";
import { useSetPassword } from "./useUsers.ts";
import {
  EMPTY_PASSWORD_FORM, placePasswordError, toPasswordRequest, validatePasswordForm,
  type ManagedUser, type PasswordErrors, type PasswordField, type PasswordForm,
} from "./users.ts";

interface Props {
  /** The user whose password is set; null when closed. */
  user: ManagedUser | null;
  isSelf: boolean;
  onClose: () => void;
  onDone: (user: ManagedUser) => void;
}

export function PasswordDialog({ user, isSelf, onClose, onDone }: Props) {
  const narrow = useMediaQuery("(max-width: 36em)");
  return (
    <Modal
      opened={user !== null}
      onClose={onClose}
      title={user ? (isSelf ? "Change your password" : `Set a password for ${user.username}`) : ""}
      fullScreen={narrow}
      size="md"
      closeButtonProps={{ "aria-label": "Close" }}
    >
      {user && <Body user={user} isSelf={isSelf} onCancel={onClose} onDone={onDone} />}
    </Modal>
  );
}

function Body({ user, isSelf, onCancel, onDone }: { user: ManagedUser; isSelf: boolean; onCancel: () => void; onDone: Props["onDone"] }) {
  const [form, setForm] = useState<PasswordForm>(EMPTY_PASSWORD_FORM);
  const [errors, setErrors] = useState<PasswordErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const setPassword = useSetPassword();

  function set(field: PasswordField, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setPassword.isPending) return;
    const found = validatePasswordForm(form, isSelf);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;
    try {
      await setPassword.mutateAsync({ id: user.id, body: toPasswordRequest(form, isSelf) });
      onDone(user);
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      const placed = placePasswordError(error);
      setErrors(placed.fields);
      setFormError(placed.form);
    }
  }

  const busy = setPassword.isPending;
  const input = (field: PasswordField, label: string, autoComplete: string) => (
    <PasswordInput
      label={label}
      name={field}
      autoComplete={autoComplete}
      value={form[field]}
      onChange={(e) => set(field, e.currentTarget.value)}
      error={errors[field]}
      disabled={busy}
      withAsterisk
    />
  );
  return (
    <form onSubmit={onSubmit} noValidate data-testid="password-form">
      <Stack>
        <Text size="sm" c="dimmed">
          {isSelf
            ? "You'll be logged out on every device, this one included, and log in again with the new password."
            : `${user.username} will be logged out on every device and must log in with the new password.`}
          {!user.is_active && " The account stays deactivated until you reactivate it."}
        </Text>
        {formError && (
          <Alert color="red" role="alert" data-testid="password-error">
            {formError}
          </Alert>
        )}
        {isSelf && input("current_password", "Current password", "current-password")}
        {input("password", "New password", "new-password")}
        {input("repeat", "Repeat new password", "new-password")}
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Set password
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
