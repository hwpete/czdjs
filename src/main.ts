import { createDouyinPlatform } from "./platform/douyin/index.ts";
import { bootGalleryApp } from "./view/ui/gallery.ts";

bootGalleryApp(createDouyinPlatform());
