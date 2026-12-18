import { createDouyinPlatform } from "./platform/douyin/index.ts";
import { bootstrapProbe } from "./probe.ts";

bootstrapProbe(createDouyinPlatform());
