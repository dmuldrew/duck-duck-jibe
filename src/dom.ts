// Finds an element of index.html by its id. Name the kind of element when you need more than the basics: $<HTMLButtonElement>('kite')
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
