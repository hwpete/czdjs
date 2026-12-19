import { createDouyinPlatform } from "./platform/douyin/index.ts";
import { bootConfirmDemoApp } from "./view/pages/confirm-demo.ts";

bootConfirmDemoApp(createDouyinPlatform());
