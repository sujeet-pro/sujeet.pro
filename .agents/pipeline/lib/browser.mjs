// Headless browser for Mermaid and PDF renders: Playwright's bundled Chromium, else an installed channel (Chrome).
import { chromium } from 'playwright';
import { config } from '../config.mjs';

export async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (err) {
    if (!/Executable doesn't exist|browserType.launch/.test(String(err))) throw err;
    return chromium.launch({ channel: config.browser.channel });
  }
}
