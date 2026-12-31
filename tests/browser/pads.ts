// A pretend game controller for the browser tests.
import type { Page } from 'playwright';

/** Call before the page loads. */
export const fakePads = (page: Page) =>
  page.addInitScript(() => {
    const pads: object[] = [];
    Object.assign(window, { pads });
    navigator.getGamepads = () => pads as Gamepad[];
  });
/** Sets what a controller is doing now: buttons held down, and the sticks. */
export const setPad = (page: Page, index: number, held: number[] = [], axes = [0, 0, 0, 0], pair = false) =>
  page.evaluate(
    ([index, held, axes, pair]) => {
      const buttons = Array.from({ length: pair ? 22 : 17 }, (_, i) => ({
        pressed: held.includes(i),
        value: +held.includes(i),
      }));
      const all = (window as unknown as { pads: object[] }).pads;
      all[index] = { index, connected: true, mapping: 'standard', id: pair ? 'Joy-Con L+R' : 'Pretend', axes, buttons };
    },
    [index, held, axes, pair] as const,
  );
/** Lets the page look at the controllers. */
export const frames = (page: Page) =>
  page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
export async function tapPad(page: Page, index: number, button: number) {
  await setPad(page, index, [button]);
  await frames(page);
  await setPad(page, index);
  await frames(page);
}
