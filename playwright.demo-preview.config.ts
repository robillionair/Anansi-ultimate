import {defineConfig} from '@playwright/test';
import config from './playwright.config';
export default defineConfig({...config,webServer:{command:'node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 1420 --strictPort --outDir E:/Anansi/previews/larp-cinematic/web-demo',cwd:'apps/web',url:'http://127.0.0.1:1420',reuseExistingServer:false,timeout:30000}});
