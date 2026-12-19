import { fail, ok } from "../types.ts";
import type { PlatformResult } from "../types.ts";
import type { LoadedImage, ResourceHost } from "../../assets/types.ts";
import { classifyDouyinError } from "./index.ts";
import { readGlobalDouyinRuntime } from "./runtime.ts";
import type { DouyinImageLike, DouyinRuntime } from "./runtime.ts";

function createImage(
  sourcePath: string,
  image: DouyinImageLike,
): Promise<PlatformResult<LoadedImage>> {
  return new Promise<PlatformResult<LoadedImage>>((resolve) => {
    let settled = false;
    const finish = (value: PlatformResult<LoadedImage>): void => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(value);
    };

    if (
      typeof image.onload !== "function" ||
      typeof image.onerror !== "function"
    ) {
      finish(fail("unavailable", "tt.createImage does not expose load events"));
      return;
    }

    image.onload(() => {
      finish(
        ok({
          path: sourcePath,
          width: typeof image.width === "number" ? image.width : undefined,
          height: typeof image.height === "number" ? image.height : undefined,
        }),
      );
    });
    image.onerror((error) => {
      const classified = classifyDouyinError(error);
      finish({ ...classified, message: `image load failed: ${classified.message}` });
    });

    try {
      image.src = sourcePath;
    } catch (error) {
      finish(classifyDouyinError(error));
    }
  });
}

export function createDouyinResourceHost(
  runtime?: DouyinRuntime,
): ResourceHost {
  return {
    loadImage(sourcePath: string) {
      if (typeof sourcePath !== "string" || sourcePath.length === 0) {
        return Promise.resolve(fail("failed", "image path is empty"));
      }
      const host = runtime ?? readGlobalDouyinRuntime();
      if (!host || typeof host.createImage !== "function") {
        return Promise.resolve(
          fail("unavailable", "tt.createImage unavailable"),
        );
      }
      let image: DouyinImageLike;
      try {
        image = host.createImage();
      } catch (error) {
        return Promise.resolve(classifyDouyinError(error));
      }
      if (!image || typeof image !== "object") {
        return Promise.resolve(
          fail("failed", "tt.createImage returned invalid image"),
        );
      }
      return createImage(sourcePath, image);
    },
  };
}
