import { createDouyinPlatform } from "./platform/douyin/index.ts";
import { bootDemoApp } from "./app/demo.ts";

bootDemoApp(createDouyinPlatform());
