// A small builder for DOM nodes: no framework, and nothing is parsed from strings.

export type Child = Node | string | null | undefined | false;

export interface Props {
  readonly className?: string;
  readonly text?: string;
  /** Attributes. `true` writes a bare attribute; `false` leaves it out. */
  readonly attrs?: Readonly<Record<string, string | number | boolean>>;
  readonly on?: Readonly<Record<string, (event: Event) => void>>;
  /** Custom properties and inline styles, e.g. { '--seat': '#B5352A' }. */
  readonly style?: Readonly<Record<string, string>>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = props.text;
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    // aria-* and data-* take the words "true" and "false"; other boolean attributes are present or absent.
    const wordy = name.startsWith('aria-') || name.startsWith('data-');
    if (typeof value === 'boolean' && wordy) node.setAttribute(name, String(value));
    else if (value === false) continue;
    else node.setAttribute(name, value === true ? '' : String(value));
  }
  for (const [type, listener] of Object.entries(props.on ?? {})) node.addEventListener(type, listener);
  for (const [name, value] of Object.entries(props.style ?? {})) node.style.setProperty(name, value);
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

/** Replaces everything inside a node with the given children. */
export function fill(node: HTMLElement, ...children: Child[]): void {
  node.replaceChildren(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false));
}
