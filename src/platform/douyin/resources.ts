import { fail, ok } from "../types.ts";
import type { PlatformResult } from "../types.ts";
import type { LoadedImage, ResourceHost } from "../../assets/types.ts";
import { classifyDouyinError } from "./index.ts";
import { readGlobalDouyinRuntime } from "./runtime.ts";
import type {
  DouyinImageLike,
  DouyinImageListener,
  DouyinRuntime,
} from "./runtime.ts";

function createImage(
  sourcePath: string,
  image: DouyinImageLike,
): Promise<PlatformResult<LoadedImage>> {
  return new Promise<PlatformResult<LoadedImage>>((resolve) => {
    let settled = false;
    let cleanup = (): void => {};
    const finish = (value: PlatformResult<LoadedImage>): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve(value);
    };
    const onLoad: DouyinImageListener = () => {
      finish(
        ok({
          path: sourcePath,
          width: typeof image.width === "number" ? image.width : undefined,
          height: typeof image.height === "number" ? image.height : undefined,
          source: image,
        }),
      );
    };
    const onError: DouyinImageListener = (error) => {
      const classified = classifyDouyinError(error);
      finish({
        ...classified,
        message: `image load failed: ${classified.message}`,
      });
    };

    // Real Douyin image objects expose addEventListener("load"|"error", ...)
    // and onload/onerror properties. Legacy listener-callback fakes are also
    // accepted by calling an existing function handler with the listener.
    if (typeof image.addEventListener === "function") {
      try {
        image.addEventListener("load", onLoad);
        image.addEventListener("error", onError);
        if (typeof image.removeEventListener === "function") {
          cleanup = (): void => {
            try {
              image.removeEventListener?.("load", onLoad);
              image.removeEventListener?.("error", onError);
            } catch {
              // Removing listeners is best effort after the image settled.
            }
          };
        }
      } catch (error) {
        finish(classifyDouyinError(error));
        return;
      }
    } else if (
      typeof image.onload === "function" ||
      typeof image.onerror === "function"
    ) {
      try {
        if (typeof image.onload === "function") {
          (image.onload as (listener: DouyinImageListener) => void).call(
            image,
            onLoad,
          );
        } else {
          image.onload = onLoad;
        }
        if (typeof image.onerror === "function") {
          (image.onerror as (listener: DouyinImageListener) => void).call(
            image,
            onError,
          );
        } else {
          image.onerror = onError;
        }
      } catch (error) {
        finish(classifyDouyinError(error));
        return;
      }
    } else {
      try {
        image.onload = onLoad;
        image.onerror = onError;
      } catch (error) {
        finish(classifyDouyinError(error));
        return;
      }
    }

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
