/**
 * The floor plan: a table so rows and columns have real headers (screen
 * readers announce "column B, row 2"). Every cell shows its code and its
 * state in words; colour is an extra signal, never the only one.
 */
import { Group, Text } from "@mantine/core";
import type { CSSProperties } from "react";

import { cellDescription, CELL_STATES, layoutGrid, STATE_TEXT, type CellState, type WarehouseMap } from "./map.ts";
import classes from "./WarehouseMap.module.css";

/** Short words for inside a cell; the legend and screen readers use the full ones. */
const CELL_WORD: Record<CellState, string> = { transfer_point: "Transfer", occupied: "Occupied", free: "Free" };

export function Legend() {
  return (
    <Group gap="md" data-testid="map-legend" role="list" aria-label="Legend">
      {CELL_STATES.map((state) => (
        <Group key={state} gap={6} role="listitem" data-testid={`legend-${state}`}>
          <span className={`${classes.swatch} ${classes[state]}`} aria-hidden />
          <Text size="sm">{STATE_TEXT[state]}</Text>
        </Group>
      ))}
    </Group>
  );
}

interface GridProps {
  map: WarehouseMap;
  /** Code of the selected cell, if any. */
  selected?: string | null;
  onSelect?: (code: string) => void;
}

export function WarehouseGrid({ map, selected = null, onSelect }: GridProps) {
  const grid = layoutGrid(map);
  return (
    <div className={classes.scroller}>
      <table
        className={classes.table}
        style={{ "--map-columns": map.warehouse.columns } as CSSProperties}
        data-testid="warehouse-map"
        data-rows={map.warehouse.rows}
        data-columns={map.warehouse.columns}
      >
        <caption className={classes.srOnly}>
          {`${map.warehouse.name}: ${map.warehouse.rows} rows by ${map.warehouse.columns} columns`}
        </caption>
        <thead>
          <tr>
            <td className={classes.corner} />
            {grid.columns.map((c) => (
              <th key={c.index} scope="col" className={classes.colHeader}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.rows.map((row) => (
            <tr key={row}>
              <th scope="row" className={classes.rowHeader}>
                {row}
              </th>
              {grid.columns.map(({ index: column }) => {
                const cell = grid.at(row, column);
                if (!cell) {
                  return (
                    <td key={column} className={`${classes.cell} ${classes.gap}`} data-testid="cell-gap">
                      <div className={classes.label}>Not in use</div>
                    </td>
                  );
                }
                const isSelected = cell.code === selected;
                return (
                  <td
                    key={column}
                    className={`${classes.cell} ${classes[cell.state]} ${isSelected ? classes.selected : ""}`}
                    data-testid={`cell-${cell.code}`}
                    data-state={cell.state}
                    data-selected={isSelected || undefined}
                  >
                    {/* A real button: reachable with Tab, opens with Enter or Space. */}
                    <button
                      type="button"
                      className={classes.cellButton}
                      aria-label={cellDescription(cell)}
                      aria-haspopup="dialog"
                      aria-pressed={isSelected}
                      onClick={() => onSelect?.(cell.code)}
                    >
                      <span className={classes.code}>{cell.code}</span>
                      <span className={classes.label} data-part="state">{CELL_WORD[cell.state]}</span>
                      {cell.pallet && <span className={classes.pallet}>{cell.pallet.pallet_number}</span>}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
