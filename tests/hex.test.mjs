import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  AXIAL_DIRECTIONS,
  HEX_COLS,
  HEX_MAP_HEIGHT_PX,
  HEX_MAP_WIDTH_PX,
  HEX_ORIGIN_X,
  HEX_ORIGIN_X_FIXED,
  HEX_ORIGIN_Y,
  HEX_ORIGIN_Y_FIXED,
  HEX_ROW_HEIGHT_FIXED,
  HEX_ROW_HEIGHT_PX,
  HEX_ROWS,
  HEX_SIZE_PX,
  HEX_STEP_FIXED,
  HEX_STEP_MILLI_PX,
  PIXEL_FIXED_SCALE,
  axialAdd,
  axialNeighbors,
  axialToOffset,
  axialToPixelFixed,
  axialSub,
  formationSlotAxial,
  hexDistance,
  isAxialInGrid,
  isOffsetInGrid,
  mirrorAxial,
  mirrorOffset,
  mirrorSlotOffset,
  offsetToAxial,
  offsetToPixelFixed,
  pixelFixedToPx,
} from "../src/core/hex/index.ts";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function readJson(relativePath) {
  return JSON.parse(await readFile(path.join(ROOT, relativePath), "utf8"));
}

test("C-01 constants stay bound to config and frozen D-02 origin", async () => {
  const hexGridRows = await readJson("config/generated/tables/hex_grid.json");
  const hexGrid = new Map(hexGridRows.map((row) => [row.key, row.value]));

  assert.equal(HEX_COLS, hexGrid.get("hex_cols"));
  assert.equal(HEX_ROWS, hexGrid.get("hex_rows"));
  assert.equal(HEX_SIZE_PX, hexGrid.get("hex_size_px"));
  assert.equal(HEX_STEP_MILLI_PX, hexGrid.get("hex_step_px"));
  assert.equal(HEX_ROW_HEIGHT_PX, hexGrid.get("hex_row_height_px"));
  assert.equal(HEX_MAP_WIDTH_PX, hexGrid.get("hex_map_px_w"));
  assert.equal(HEX_MAP_HEIGHT_PX, hexGrid.get("hex_map_px_h"));
  assert.equal(HEX_COLS * HEX_ROWS, 600);

  assert.equal(HEX_ORIGIN_X, 56.0251);
  assert.equal(HEX_ORIGIN_Y, 88.5);
  assert.equal(PIXEL_FIXED_SCALE, 10000);
  assert.equal(HEX_STEP_FIXED, HEX_STEP_MILLI_PX * 10);
  assert.equal(HEX_ROW_HEIGHT_FIXED, HEX_ROW_HEIGHT_PX * PIXEL_FIXED_SCALE);
  assert.equal(HEX_ORIGIN_X_FIXED, HEX_ORIGIN_X * PIXEL_FIXED_SCALE);
  assert.equal(HEX_ORIGIN_Y_FIXED, HEX_ORIGIN_Y * PIXEL_FIXED_SCALE);
});

test("TC-MAP-04 odd-r offset, axial conversion and hex distance", () => {
  const cells = new Set();
  for (let row = 0; row < HEX_ROWS; row += 1) {
    for (let col = 0; col < HEX_COLS; col += 1) {
      const expected = { q: col - Math.floor(row / 2), r: row };
      const axial = offsetToAxial(col, row);
      assert.deepEqual(axial, expected, `odd-r -> axial ${col},${row}`);
      assert.deepEqual(axialToOffset(axial), { col, row }, `roundtrip ${col},${row}`);
      cells.add(`${axial.q},${axial.r}`);
    }
  }
  assert.equal(cells.size, 600);

  assert.deepEqual(AXIAL_DIRECTIONS, [
    { q: 1, r: 0 },
    { q: 1, r: -1 },
    { q: 0, r: -1 },
    { q: -1, r: 0 },
    { q: -1, r: 1 },
    { q: 0, r: 1 },
  ]);

  const origin = offsetToAxial(9, 27);
  const neighborOffsets = new Set();
  for (const direction of AXIAL_DIRECTIONS) {
    const neighbor = axialAdd(origin, direction);
    assert.equal(hexDistance(origin, neighbor), 1);
    assert.equal(hexDistance(neighbor, origin), 1);
    const offset = axialToOffset(neighbor);
    neighborOffsets.add(`${offset.col},${offset.row}`);
  }
  assert.equal(neighborOffsets.size, 6);
  assert.equal(axialNeighbors(origin).length, 6);

  assert.equal(
    hexDistance({ q: 0, r: 0 }, { q: 0, r: 0 }),
    0,
  );
  assert.equal(
    hexDistance({ q: 0, r: 0 }, { q: 3, r: -1 }),
    3,
  );
  assert.equal(
    hexDistance({ q: 0, r: 0 }, { q: 2, r: 3 }),
    5,
  );
  assert.equal(
    hexDistance({ q: -2, r: 4 }, { q: 3, r: -2 }),
    Math.max(5, 6, 1),
  );
  assert.deepEqual(
    axialSub({ q: 3, r: -2 }, { q: -2, r: 4 }),
    { q: 5, r: -6 },
  );
});

test("TC-MAP-04 distance matches max(abs(dq),abs(dr),abs(dq+dr)) for all cells", () => {
  const cells = [];
  for (let row = 0; row < HEX_ROWS; row += 1) {
    for (let col = 0; col < HEX_COLS; col += 1) {
      cells.push(offsetToAxial(col, row));
    }
  }
  for (let i = 0; i < cells.length; i += 7) {
    for (let j = 0; j < cells.length; j += 11) {
      const a = cells[i];
      const b = cells[j];
      const dq = b.q - a.q;
      const dr = b.r - a.r;
      assert.equal(
        hexDistance(a, b),
        Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr)),
      );
    }
  }
});

test("TC-MAP-05 fixed-point pixel conversion uses 31177 milli-px step and 27px rows", () => {
  const origin = offsetToPixelFixed({ col: 0, row: 0 });
  assert.deepEqual(origin, { x: 560251, y: 885000 });
  assert.deepEqual(pixelFixedToPx(origin), { x: 56.0251, y: 88.5 });

  const east = offsetToPixelFixed({ col: 1, row: 0 });
  assert.deepEqual(east, { x: 560251 + 311770, y: 885000 });
  assert.equal(east.x - origin.x, HEX_STEP_FIXED);
  assert.equal((east.x - origin.x) / 10, HEX_STEP_MILLI_PX);
  assert.equal(pixelFixedToPx(east).x - pixelFixedToPx(origin).x, 31.177);

  const oddRow = offsetToPixelFixed({ col: 0, row: 1 });
  assert.deepEqual(oddRow, { x: 560251 + 155885, y: 885000 + 270000 });
  assert.equal(oddRow.x - origin.x, HEX_STEP_FIXED / 2);
  assert.equal(oddRow.y - origin.y, HEX_ROW_HEIGHT_FIXED);
  assert.equal(Math.round((pixelFixedToPx(oddRow).x - pixelFixedToPx(origin).x) * 1e4), 155885);
  assert.equal(Math.round((pixelFixedToPx(oddRow).y - pixelFixedToPx(origin).y) * 1e4), 270000);

  const nextRow = offsetToPixelFixed({ col: 1, row: 1 });
  assert.equal(nextRow.x - oddRow.x, HEX_STEP_FIXED);
  assert.equal(nextRow.y, oddRow.y);

  for (let row = 0; row < HEX_ROWS; row += 1) {
    for (let col = 0; col < HEX_COLS; col += 1) {
      const viaOffset = offsetToPixelFixed({ col, row });
      const viaAxial = axialToPixelFixed(offsetToAxial(col, row));
      assert.deepEqual(viaOffset, viaAxial);
      assert.equal(Number.isInteger(viaOffset.x), true);
      assert.equal(Number.isInteger(viaOffset.y), true);
    }
  }

  const minX = offsetToPixelFixed({ col: 0, row: 0 }).x;
  const maxX = offsetToPixelFixed({ col: 19, row: 29 }).x;
  const minY = offsetToPixelFixed({ col: 0, row: 0 }).y;
  const maxY = offsetToPixelFixed({ col: 0, row: 29 }).y;
  assert.equal(minX - HEX_SIZE_PX * PIXEL_FIXED_SCALE, 380251);
  assert.equal(maxX + HEX_SIZE_PX * PIXEL_FIXED_SCALE, 6639766 + 180000);
  assert.equal(minY - HEX_SIZE_PX * PIXEL_FIXED_SCALE, 705000);
  assert.equal(maxY + HEX_SIZE_PX * PIXEL_FIXED_SCALE, 8895000);
  assert.equal(Math.round(pixelFixedToPx(origin).x * 1e4), 560251);
  assert.equal(Math.round(pixelFixedToPx(origin).y * 1e4), 885000);
  assert.equal(HEX_SIZE_PX, 18);
  assert.equal(HEX_MAP_WIDTH_PX, 628);
  assert.equal(HEX_MAP_HEIGHT_PX, 819);
});

test("grid boundary checks cover corners and reject non-hex coordinates", () => {
  assert.equal(isOffsetInGrid(0, 0), true);
  assert.equal(isOffsetInGrid(19, 0), true);
  assert.equal(isOffsetInGrid(0, 29), true);
  assert.equal(isOffsetInGrid(19, 29), true);
  assert.equal(isOffsetInGrid(-1, 0), false);
  assert.equal(isOffsetInGrid(20, 0), false);
  assert.equal(isOffsetInGrid(0, -1), false);
  assert.equal(isOffsetInGrid(0, 30), false);
  assert.equal(isOffsetInGrid(0.5, 0), false);

  for (let row = 0; row < HEX_ROWS; row += 1) {
    for (let col = 0; col < HEX_COLS; col += 1) {
      assert.equal(isAxialInGrid(offsetToAxial(col, row)), true);
    }
  }
  assert.equal(isAxialInGrid(offsetToAxial(-1, 0)), false);
  assert.equal(isAxialInGrid(offsetToAxial(20, 29)), false);
  assert.equal(isAxialInGrid({ q: 0.5, r: 0 }), false);
});

test("TC-FORM-09 center rotation and slot mirror use (-dq,-dr) only", async () => {
  for (let row = 0; row < HEX_ROWS; row += 1) {
    for (let col = 0; col < HEX_COLS; col += 1) {
      const axial = offsetToAxial(col, row);
      const rotated = mirrorOffset(col, row);
      assert.deepEqual(mirrorAxial(axial), offsetToAxial(rotated.col, rotated.row));
      assert.deepEqual(mirrorAxial(mirrorAxial(axial)), axial);
      assert.deepEqual(mirrorOffset(rotated.col, rotated.row), { col, row });
      assert.equal(hexDistance(axial, mirrorAxial(axial)) <= 34, true);
      assert.equal(
        axialToOffset(mirrorAxial(axial)).col,
        19 - col,
      );
      assert.equal(
        axialToOffset(mirrorAxial(axial)).row,
        29 - row,
      );
    }
  }

  assert.deepEqual(mirrorAxial({ q: 5, r: 29 }), { q: 0, r: 0 });
  assert.deepEqual(mirrorSlotOffset({ dq: 0, dr: 1 }), { dq: 0, dr: -1 });
  assert.deepEqual(mirrorSlotOffset({ dq: -1, dr: 1 }), { dq: 1, dr: -1 });
  assert.deepEqual(mirrorSlotOffset({ dq: 1, dr: 0 }), { dq: -1, dr: 0 });
  assert.deepEqual(mirrorSlotOffset(mirrorSlotOffset({ dq: 1, dr: 1 })), {
    dq: 1,
    dr: 1,
  });

  const slots = await readJson("config/generated/tables/formation_slots.json");
  const expectedEnemyOffsets = {
    form_qinglong: [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, -1],
    ],
    form_shemao: [
      [0, 0],
      [0, 1],
      [-1, 1],
      [-1, 2],
    ],
    form_bagua: [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [-1, 1],
      [0, -1],
      [1, -1],
    ],
  };
  const general = offsetToAxial(9, 26);
  const enemyGeneral = mirrorAxial(general);
  const actualEnemyOffsets = {};
  for (const slot of slots) {
    const offset = { dq: slot.offset_q, dr: slot.offset_r };
    const allySlot = formationSlotAxial(general, offset, "ally");
    const enemySlot = formationSlotAxial(enemyGeneral, offset, "enemy");
    assert.deepEqual(allySlot, {
      q: general.q + offset.dq,
      r: general.r + offset.dr,
    });
    assert.deepEqual(enemySlot, mirrorAxial(allySlot));
    const mirrored = mirrorSlotOffset(offset);
    assert.deepEqual(enemySlot, {
      q: enemyGeneral.q + mirrored.dq,
      r: enemyGeneral.r + mirrored.dr,
    });
    if (slot.offset_r !== 0 && slot.offset_q !== 0) {
      const forbidden = {
        q: enemyGeneral.q + slot.offset_q,
        r: enemyGeneral.r - slot.offset_r,
      };
      assert.notDeepEqual(enemySlot, forbidden);
    }
    (actualEnemyOffsets[slot.formation_id] ??= []).push([
      enemySlot.q - enemyGeneral.q,
      enemySlot.r - enemyGeneral.r,
    ]);
  }
  assert.deepEqual(
    {
      form_qinglong: actualEnemyOffsets.form_qinglong,
      form_shemao: actualEnemyOffsets.form_shemao,
      form_bagua: actualEnemyOffsets.form_bagua,
    },
    expectedEnemyOffsets,
  );

  const qinglongGongbing = slots.find(
    (slot) => slot.formation_id === "form_qinglong" && slot.slot_index === 4,
  );
  assert.deepEqual(
    mirrorSlotOffset({
      dq: qinglongGongbing.offset_q,
      dr: qinglongGongbing.offset_r,
    }),
    { dq: 0, dr: -1 },
  );

  for (const slot of slots) {
    const offset = { dq: slot.offset_q, dr: slot.offset_r };
    const enemyGeneralNearEdge = offsetToAxial(9, 3);
    const enemySlot = formationSlotAxial(enemyGeneralNearEdge, offset, "enemy");
    assert.equal(isAxialInGrid(enemySlot), true);
  }
});
