import {defineConfig} from '@playwright/test';
import base from './playwright.config';
// Reviewer-only capture; same suite, bounds, workers and web server.
export default defineConfig({...base,use:{...base.use,screenshot:'only-on-failure'}});
