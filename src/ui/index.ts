// Menus and HUD in plain DOM and CSS; no UI framework.

export function mountUi(root: HTMLElement): void {
  const title = document.createElement('h1');
  title.textContent = 'Phố Phường';
  root.append(title);
}
