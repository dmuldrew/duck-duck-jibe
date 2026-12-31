// A square code that a phone's camera reads as a link. Drawn here, so nothing is loaded from another site.
import { encode } from 'uqr';

const NS = 'http://www.w3.org/2000/svg';
/** Fills an <svg> with the code for a link. The quiet edge around it is part of what cameras need. */
export function drawQR(svg: Element, link: string) {
  if (svg.getAttribute('data-link') === link) return;
  svg.setAttribute('data-link', link);
  const { data, size } = encode(link, { ecc: 'M', border: 3 });
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  const dots = document.createElementNS(NS, 'path');
  dots.setAttribute('d', data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ''))).join(''));
  svg.replaceChildren(dots);
}
