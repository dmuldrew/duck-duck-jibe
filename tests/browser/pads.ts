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
export const setPad = (page: Page, index: number, held: number[] = [], axes = [0, 0, 0, 0]) =>
  page.evaluate(
    ([index, held, axes]) => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i), value: +held.includes(i) }));
      const all = (window as unknown as { pads: object[] }).pads;
      all[index] = { index, connected: true, mapping: 'standard', id: 'Pretend', axes, buttons };
    },
    [index, held, axes] as const,
  );
const frames = (page: Page) =>
  page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
export async function tapPad(page: Page, index: number, button: number) {
  await setPad(page, index, [button]);
  await frames(page);
  await setPad(page, index);
  await frames(page);
}
