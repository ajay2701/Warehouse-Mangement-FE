/** Small pieces shared by the pages, so the look stays the same everywhere. */
import { Avatar, Badge, Box, Card, Text, type MantineColor } from "@mantine/core";
import type { ReactNode } from "react";

import { initials } from "./initials.ts";

/** A status in words with a coloured dot ("● Active"). The word is the signal; the colour helps. */
export function StatusPill({ color, children, testId }: { color: MantineColor; children: ReactNode; testId?: string }) {
  return (
    <Badge
      variant="light"
      color={color}
      size="lg"
      leftSection={<Box component="span" w={6} h={6} bg={`${color}.6`} style={{ borderRadius: "50%" }} aria-hidden />}
      // flex: none: the word is the signal, so the pill never shrinks into "Acti…".
      style={{ border: `1px solid var(--mantine-color-${color}-2)`, fontSize: "var(--mantine-font-size-sm)", flex: "none" }}
      data-testid={testId}
    >
      {children}
    </Badge>
  );
}

/** A count with its label above and an optional note below. */
export function StatCard({ label, value, note, testId }: { label: string; value: ReactNode; note?: string; testId: string }) {
  return (
    <Card padding="md">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz={28} fw={700} lh={1.3} data-testid={testId}>
        {value}
      </Text>
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
    </Card>
  );
}

/** A user's initials in a grey square; hidden from screen readers, which read the name next to it. */
export function Initials({ name }: { name: string }) {
  return (
    <Avatar radius="md" color="gray" variant="light" size={38} aria-hidden style={{ border: "1px solid var(--mantine-color-gray-3)", flex: "none" }}>
      <Text size="xs" fw={700} c="dark">
        {initials(name)}
      </Text>
    </Avatar>
  );
}
