import { Badge, Card, createTheme, Modal, Paper, Table } from "@mantine/core";

/**
 * One place for the app's look: a quiet grey frame, white rounded panels,
 * black primary buttons. The map, shuttle and status colours are set where
 * they're used (green free, red occupied, ...), never by the primary colour.
 */
export const theme = createTheme({
  primaryColor: "dark",
  primaryShade: { light: 9, dark: 6 },
  defaultRadius: "md",
  black: "#111111",
  headings: { fontWeight: "700" },
  components: {
    Card: Card.extend({ defaultProps: { radius: "lg", withBorder: true, shadow: "none" } }),
    Paper: Paper.extend({ defaultProps: { radius: "lg" } }),
    // Sentence case ("Active", "Idle"), not the default capitals.
    Badge: Badge.extend({ defaultProps: { radius: "xl" }, styles: { root: { textTransform: "none", fontWeight: 500 } } }),
    Modal: Modal.extend({ defaultProps: { radius: "lg", padding: "lg" }, styles: { title: { fontWeight: 700, fontSize: "var(--mantine-font-size-lg)" } } }),
    Table: Table.extend({ styles: { th: { color: "var(--mantine-color-dimmed)", fontWeight: 500 } } }),
  },
});
