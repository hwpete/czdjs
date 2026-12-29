import { deflateSync, inflateSync } from "node:zlib";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

function parsePngHeader(bytes) {
  if (!bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("invalid PNG signature");
  }
  let offset = 8;
  let header = null;
  const idatChunks = [];
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString("ascii");
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new Error("truncated PNG chunk");
    }
    const data = bytes.subarray(dataStart, dataEnd);
    if (type === "IHDR") {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12],
      };
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }
  if (!header) {
    throw new Error("PNG IHDR missing");
  }
  if (
    header.bitDepth !== 8 ||
    header.colorType !== 6 ||
    header.compression !== 0 ||
    header.filter !== 0 ||
    header.interlace !== 0
  ) {
    throw new Error(
      `unsupported PNG layout: bitDepth=${header.bitDepth} colorType=${header.colorType} interlace=${header.interlace}`,
    );
  }
  return { header, idat: Buffer.concat(idatChunks) };
}

function paeth(left, up, upLeft) {
  const base = left + up - upLeft;
  const leftDistance = Math.abs(base - left);
  const upDistance = Math.abs(base - up);
  const upLeftDistance = Math.abs(base - upLeft);
  if (leftDistance <= upDistance && leftDistance <= upLeftDistance) return left;
  if (upDistance <= upLeftDistance) return up;
  return upLeft;
}

export function decodeRgbaPng(bytes) {
  const { header, idat } = parsePngHeader(bytes);
  const stride = header.width * 4;
  const expected = (stride + 1) * header.height;
  const inflated = inflateSync(idat);
  if (inflated.length !== expected) {
    throw new Error(`unexpected PNG payload size: ${inflated.length} != ${expected}`);
  }
  const rgba = new Uint8Array(stride * header.height);
  for (let y = 0; y < header.height; y += 1) {
    const rowOffset = y * (stride + 1);
    const filter = inflated[rowOffset];
    const sourceOffset = rowOffset + 1;
    const targetOffset = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const value = inflated[sourceOffset + x];
      const left = x >= 4 ? rgba[targetOffset + x - 4] : 0;
      const up = y > 0 ? rgba[targetOffset - stride + x] : 0;
      const upLeft = y > 0 && x >= 4 ? rgba[targetOffset - stride + x - 4] : 0;
      let decoded;
      if (filter === 0) decoded = value;
      else if (filter === 1) decoded = (value + left) & 0xff;
      else if (filter === 2) decoded = (value + up) & 0xff;
      else if (filter === 3) decoded = (value + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) decoded = (value + paeth(left, up, upLeft)) & 0xff;
      else throw new Error(`unsupported PNG filter: ${filter}`);
      rgba[targetOffset + x] = decoded;
    }
  }
  return { width: header.width, height: header.height, data: rgba };
}

export function encodeIndexedPng({ width, height, indices, palette }) {
  if (palette.length === 0 || palette.length > 256) {
    throw new Error(`invalid palette length: ${palette.length}`);
  }
  if (indices.length !== width * height) {
    throw new Error("palette index buffer size mismatch");
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 3;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const plte = Buffer.alloc(palette.length * 3);
  const trns = Buffer.alloc(palette.length);
  for (let index = 0; index < palette.length; index += 1) {
    const [red, green, blue, alpha] = palette[index];
    plte[index * 3] = red;
    plte[index * 3 + 1] = green;
    plte[index * 3 + 2] = blue;
    trns[index] = alpha;
  }
  let trnsLength = trns.length;
  while (trnsLength > 0 && trns[trnsLength - 1] === 255) {
    trnsLength -= 1;
  }
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * (width + 1);
    raw[rowOffset] = 0;
    raw.set(indices.subarray(y * width, (y + 1) * width), rowOffset + 1);
  }
  const compressed = deflateSync(raw, { level: 9, memLevel: 9, strategy: 0 });
  const chunks = [
    PNG_SIGNATURE,
    makeChunk("IHDR", ihdr),
    makeChunk("PLTE", plte),
  ];
  if (trnsLength > 0) {
    chunks.push(makeChunk("tRNS", trns.subarray(0, trnsLength)));
  }
  chunks.push(makeChunk("IDAT", compressed), makeChunk("IEND", Buffer.alloc(0)));
  return Buffer.concat(chunks);
}
function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function colorKey(red, green, blue, alpha) {
  return red * 16777216 + green * 65536 + blue * 256 + alpha;
}

function premultiply(red, green, blue, alpha) {
  const factor = alpha / 255;
  return [red * factor, green * factor, blue * factor, alpha];
}

function measureBox(items) {
  let min0 = 255;
  let max0 = 0;
  let min1 = 255;
  let max1 = 0;
  let min2 = 255;
  let max2 = 0;
  let min3 = 255;
  let max3 = 0;
  let totalCount = 0;
  for (const item of items) {
    if (item.p0 < min0) min0 = item.p0;
    if (item.p0 > max0) max0 = item.p0;
    if (item.p1 < min1) min1 = item.p1;
    if (item.p1 > max1) max1 = item.p1;
    if (item.p2 < min2) min2 = item.p2;
    if (item.p2 > max2) max2 = item.p2;
    if (item.p3 < min3) min3 = item.p3;
    if (item.p3 > max3) max3 = item.p3;
    totalCount += item.count;
  }
  return {
    items,
    totalCount,
    min: [min0, min1, min2, min3],
    max: [max0, max1, max2, max3],
    ranges: [max0 - min0, max1 - min1, max2 - min2, max3 - min3],
    maxRange: Math.max(max0 - min0, max1 - min1, max2 - min2, max3 - min3),
  };
}

function splitBox(box) {
  const channel = box.ranges.indexOf(box.maxRange);
  const valueKey = channel === 0 ? "p0" : channel === 1 ? "p1" : channel === 2 ? "p2" : "p3";
  const sorted = [...box.items].sort(
    (left, right) => left[valueKey] - right[valueKey] || left.key - right.key,
  );
  const half = box.totalCount / 2;
  let accumulated = 0;
  let splitIndex = 1;
  for (let index = 0; index < sorted.length - 1; index += 1) {
    accumulated += sorted[index].count;
    if (accumulated >= half) {
      splitIndex = index + 1;
      break;
    }
  }
  if (splitIndex <= 0) splitIndex = 1;
  if (splitIndex >= sorted.length) splitIndex = sorted.length - 1;
  return [measureBox(sorted.slice(0, splitIndex)), measureBox(sorted.slice(splitIndex))];
}

function buildPalette(items, maxColors) {
  if (items.length <= maxColors) {
    return items.map((item) => [item.r, item.g, item.b, item.a]);
  }

  // Keep the dominant opaque fill colours exact so contrast-critical brand
  // colours do not drift; only the remaining budget is quantized.
  const reserved = [];
  const reservedKeys = new Set();
  const opaqueByCount = items
    .filter((item) => item.a === 255)
    .sort((left, right) => right.count - left.count || left.key - right.key);
  for (const item of opaqueByCount) {
    if (reserved.length >= 24) break;
    reservedKeys.add(item.key);
    reserved.push([item.r, item.g, item.b, item.a]);
  }
  const workingItems = items.filter((item) => !reservedKeys.has(item.key));
  const workingBudget = Math.max(2, maxColors - reserved.length);
  if (workingItems.length <= workingBudget) {
    return [...reserved, ...workingItems.map((item) => [item.r, item.g, item.b, item.a])];
  }

  let boxes = [measureBox(workingItems)];
  while (boxes.length < workingBudget) {
    let bestIndex = -1;
    let bestScore = -1;
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index];
      if (box.items.length < 2 || box.maxRange === 0) continue;
      const score = box.maxRange * Math.log2(box.totalCount + 1);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) break;
    const [left, right] = splitBox(boxes[bestIndex]);
    boxes.splice(bestIndex, 1, left, right);
  }
  const centroids = [];
  for (const box of boxes) {
    let sum0 = 0;
    let sum1 = 0;
    let sum2 = 0;
    let sum3 = 0;
    let weight = 0;
    for (const item of box.items) {
      sum0 += item.p0 * item.count;
      sum1 += item.p1 * item.count;
      sum2 += item.p2 * item.count;
      sum3 += item.p3 * item.count;
      weight += item.count;
    }
    if (weight > 0) {
      centroids.push([sum0 / weight, sum1 / weight, sum2 / weight, sum3 / weight]);
    }
  }

  // Lloyd refinement in premultiplied RGBA space. Median-cut gives a stable
  // deterministic initialisation; a few passes substantially reduce palette
  // error without any external image library.
  for (let iteration = 0; iteration < 8; iteration += 1) {
    const sums = Array.from({ length: centroids.length }, () => [0, 0, 0, 0, 0]);
    for (const item of items) {
      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (let index = 0; index < centroids.length; index += 1) {
        const centroid = centroids[index];
        const d0 = item.p0 - centroid[0];
        const d1 = item.p1 - centroid[1];
        const d2 = item.p2 - centroid[2];
        const d3 = item.p3 - centroid[3];
        const distance = d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3;
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      }
      const sum = sums[bestIndex];
      sum[0] += item.p0 * item.count;
      sum[1] += item.p1 * item.count;
      sum[2] += item.p2 * item.count;
      sum[3] += item.p3 * item.count;
      sum[4] += item.count;
    }
    for (let index = 0; index < centroids.length; index += 1) {
      const sum = sums[index];
      if (sum[4] > 0) {
        centroids[index] = [
          sum[0] / sum[4],
          sum[1] / sum[4],
          sum[2] / sum[4],
          sum[3] / sum[4],
        ];
      }
    }
  }

  const palette = [];
  const seen = new Set(reservedKeys);
  for (const color of reserved) {
    palette.push(color);
  }
  for (const centroid of centroids) {
    const alpha = Math.max(1, clampByte(centroid[3]));
    const red = clampByte(centroid[0] * (255 / alpha));
    const green = clampByte(centroid[1] * (255 / alpha));
    const blue = clampByte(centroid[2] * (255 / alpha));
    const key = colorKey(red, green, blue, alpha);
    if (!seen.has(key)) {
      seen.add(key);
      palette.push([red, green, blue, alpha]);
    }
  }
  palette.sort((left, right) => {
    const leftKey = (left[3] << 24) | (left[0] << 16) | (left[1] << 8) | left[2];
    const rightKey = (right[3] << 24) | (right[0] << 16) | (right[1] << 8) | right[2];
    return leftKey - rightKey;
  });
  return palette;
}

export function quantizeRgbaPng(pngBytes, options = {}) {
  const maxColors = Math.max(2, Math.min(256, options.maxColors ?? 256));
  const image = decodeRgbaPng(pngBytes);
  const counts = new Map();
  let transparentCount = 0;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const red = image.data[offset];
    const green = image.data[offset + 1];
    const blue = image.data[offset + 2];
    const alpha = image.data[offset + 3];
    if (alpha === 0) {
      transparentCount += 1;
      continue;
    }
    const key = colorKey(red, green, blue, alpha);
    const current = counts.get(key);
    if (current) {
      current.count += 1;
    } else {
      counts.set(key, { key, r: red, g: green, b: blue, a: alpha, count: 1 });
    }
  }

  const uniqueColors = [...counts.values()];
  for (const item of uniqueColors) {
    const premultiplied = premultiply(item.r, item.g, item.b, item.a);
    item.p0 = premultiplied[0];
    item.p1 = premultiplied[1];
    item.p2 = premultiplied[2];
    item.p3 = premultiplied[3];
  }

  const opaquePalette = buildPalette(uniqueColors, maxColors - 1);
  const palette = [[0, 0, 0, 0], ...opaquePalette];
  const palettePremultiplied = palette.map((color) =>
    premultiply(color[0], color[1], color[2], color[3]),
  );
  const lookup = new Map();
  lookup.set(colorKey(0, 0, 0, 0), 0);

  const assignNearest = (red, green, blue, alpha) => {
    const [p0, p1, p2, p3] = premultiply(red, green, blue, alpha);
    let bestIndex = 1;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 1; index < palette.length; index += 1) {
      const candidate = palettePremultiplied[index];
      const d0 = p0 - candidate[0];
      const d1 = p1 - candidate[1];
      const d2 = p2 - candidate[2];
      const d3 = p3 - candidate[3];
      const distance = d0 * d0 + d1 * d1 + d2 * d2 + d3 * d3;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    return bestIndex;
  };

  for (const item of uniqueColors) {
    lookup.set(item.key, assignNearest(item.r, item.g, item.b, item.a));
  }

  const indices = new Uint8Array(image.width * image.height);
  let pixelIndex = 0;
  for (let offset = 0; offset < image.data.length; offset += 4) {
    const alpha = image.data[offset + 3];
    if (alpha === 0) {
      indices[pixelIndex] = 0;
    } else {
      const key = colorKey(
        image.data[offset],
        image.data[offset + 1],
        image.data[offset + 2],
        alpha,
      );
      indices[pixelIndex] = lookup.get(key) ?? 0;
    }
    pixelIndex += 1;
  }

  const bytes = encodeIndexedPng({
    width: image.width,
    height: image.height,
    indices,
    palette,
  });
  return {
    bytes,
    width: image.width,
    height: image.height,
    paletteSize: palette.length,
    uniqueColors: uniqueColors.length,
    transparentCount,
  };
}