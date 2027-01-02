/** Chrome's computed accessibility data, over CDP. */
import type { Page } from '@playwright/test';

export interface AxInfo {
  role: string;
  name: string;
  description: string;
}

/** The node Chrome exposes to assistive tech for the element that `expression` evaluates to. */
export async function axNode(page: Page, expression: string): Promise<AxInfo> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { result } = await cdp.send('Runtime.evaluate', { expression });
    const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
    const node = nodes[0];
    return {
      role: String(node?.role?.value ?? ''),
      name: String(node?.name?.value ?? '').trim(),
      description: String(node?.description?.value ?? '').trim(),
    };
  } finally {
    await cdp.detach();
  }
}
